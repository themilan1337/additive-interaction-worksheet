# Run epiR::epi.interaction (delta method, Hosmer and Lemeshow) and interactionR::interactionR_mover (Zou's MOVER)
# on the worksheet's check tables, each fitted as a saturated model, and write results/r_validation.json.
#
# The two packages pull in about 40 heavy dependencies (sf, flextable, ...) that the functions used here never
# call, so instead of installing them this script sources the functions' own files from the CRAN source tarballs:
#   epiR 3.0.1: R/epi.interaction.R            interactionR 0.1.7: R/helpers.R, R/interactionR_mover.R, data/OCdata.rda
# Usage (from the repository root):  Rscript scripts/r/validate.R
suppressMessages(library(jsonlite))
src <- "data/cache/r-src"
dir.create(src, recursive = TRUE, showWarnings = FALSE)
pkgs <- c(epiR = "3.0.1", interactionR = "0.1.7")
for (p in names(pkgs)) {
  tgz <- file.path(src, sprintf("%s_%s.tar.gz", p, pkgs[[p]]))
  if (!file.exists(tgz)) {
    url <- sprintf("https://cloud.r-project.org/src/contrib/%s_%s.tar.gz", p, pkgs[[p]])
    ok <- try(download.file(url, tgz, quiet = TRUE), silent = TRUE)
    if (inherits(ok, "try-error")) download.file(sprintf("https://cloud.r-project.org/src/contrib/Archive/%s/%s_%s.tar.gz", p, p, pkgs[[p]]), tgz, quiet = TRUE)
  }
  untar(tgz, exdir = src)
}
source(file.path(src, "epiR/R/epi.interaction.R"))
source(file.path(src, "interactionR/R/helpers.R"))
source(file.path(src, "interactionR/R/interactionR_mover.R"))
load(file.path(src, "interactionR/data/OCdata.rda"))

# Groups ordered 00, 10, 01, 11 (xA, xB); 'other' is non-cases, controls or person-time.
long <- function(cases, other) {
  data.frame(xA = c(0, 1, 0, 1), xB = c(0, 0, 1, 1), cases = cases, other = other)
}
# The fitted data live in the global environment: epiR's confint() and interactionR's update() re-evaluate the
# model call there.
fit <- function(cases, other, design) {
  d <- long(cases, other)
  if (design == "rate") {
    assign("dd", d, envir = .GlobalEnv)
    return(glm(cases ~ xA * xB + offset(log(other)), family = poisson, data = dd, control = glm.control(epsilon = 1e-14, maxit = 200)))
  }
  assign("dd", data.frame(xA = rep(d$xA, 2), xB = rep(d$xB, 2), y = rep(c(1, 0), each = 4), w = c(d$cases, d$other)), envir = .GlobalEnv)
  if (design == "odds") {
    # one row per person (no weights), so interactionR's recode step can refit the model from model.frame()
    assign("dd", dd[rep(seq_len(nrow(dd)), dd$w), c("xA", "xB", "y")], envir = .GlobalEnv)
    return(glm(y ~ xA * xB, family = binomial, data = dd, control = glm.control(epsilon = 1e-14, maxit = 200)))
  }
  # risk: log-binomial; saturated, so start at the observed log risks
  r <- d$cases / (d$cases + d$other)
  assign("st", c(log(r[1]), log(r[2] / r[1]), log(r[3] / r[1]), log(r[4] * r[1] / (r[2] * r[3]))), envir = .GlobalEnv)
  glm(y ~ xA * xB, family = binomial(link = "log"), weights = w, data = dd, start = st, control = glm.control(epsilon = 1e-14, maxit = 200))
}

run <- function(id, cases, other, design, recode = FALSE) {
  m <- fit(cases, other, design)
  out <- list(id = id, design = design, cases = cases, other = other, recode = recode)
  if (!recode) {
    e <- suppressWarnings(epi.interaction(model = m, coef = c(2, 3, 4), param = "product", conf.level = 0.95))
    out$epiR <- list(reri = unlist(e$reri), apab = unlist(e$apab), s = unlist(e$s))
  }
  mv <- suppressWarnings(interactionR_mover(m, exposure_names = c("xA", "xB"), ci.level = 0.95, em = FALSE, recode = recode))
  d <- mv$dframe
  row <- function(name) unname(unlist(d[d$Measures == name, c("Estimates", "CI.ll", "CI.ul")]))
  out$interactionR_mover <- list(reri = row("RERI"), ap = row("AP"), s = row("SI"), or11 = row("OR11"), or10 = row("OR10"), or01 = row("OR01"))
  out
}

res <- list(
  versions = list(R = paste(R.version$major, R.version$minor, sep = "."), epiR = pkgs[["epiR"]], interactionR = pkgs[["interactionR"]]),
  oc_counts = as.list(aggregate(rep(1, nrow(OCdata)), by = list(alc = OCdata$alc, smk = OCdata$smk, oc = OCdata$oc), FUN = sum)),
  cases = list(
    run("rothman_keller", c(3, 6, 8, 225), c(20, 12, 18, 166), "odds"),
    run("nitrates", c(112, 27, 67, 16), c(709 - 112, 138 - 27, 380 - 67, 57 - 16), "risk"),
    run("rates_made_up", c(15, 24, 21, 52), c(10000, 9000, 8500, 7200), "rate"),
    run("preventive_made_up", c(40, 22, 45, 30), c(160, 178, 155, 170), "odds"),
    run("preventive_made_up", c(40, 22, 45, 30), c(160, 178, 155, 170), "odds", recode = TRUE)
  )
)
# interactionR on its own OCdata (the same Rothman and Keller data, one row per person), to tie the counts to it.
moc <- glm(oc ~ alc * smk, family = binomial, data = OCdata, control = glm.control(epsilon = 1e-14, maxit = 200))
d <- interactionR_mover(moc, exposure_names = c("alc", "smk"), ci.level = 0.95, em = FALSE, recode = FALSE)$dframe
res$ocdata_mover <- lapply(c(RERI = "RERI", AP = "AP", SI = "SI"), function(n) unname(unlist(d[d$Measures == n, c("Estimates", "CI.ll", "CI.ul")])))
dir.create("results", showWarnings = FALSE)
write_json(res, "results/r_validation.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
cat("wrote results/r_validation.json\n")
