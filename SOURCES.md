# Sources

Public sources used by the code. Files and pages were read on 19 to 26 November 2026.

## Software and web pages

- Stata manual, `reri`: https://www.stata.com/manuals/rreri.pdf
- `epiR` 3.0.1, `epi.interaction` help page: https://search.r-project.org/CRAN/refmans/epiR/html/epi.interaction.html
- `interactionR` 0.1.7: https://cran.r-project.org/package=interactionR

## Papers

- Hosmer DW, Lemeshow S. Confidence interval estimation of interaction. *Epidemiology* 1992;3:452-456.
  doi:10.1097/00001648-199209000-00012 (method as given by the software above).
- Zou GY. On the estimation of additive interaction by use of the four-by-two table and beyond. *Am J Epidemiol*
  2008;168:212-224. doi:10.1093/aje/kwn104. The web supplement with the SAS code was read; the article was not.
- Andersson T, Alfredsson L, Källberg H, Zdravkovic S, Ahlbom A. Calculating measures of biological interaction.
  *Eur J Epidemiol* 2005;20:575-579. doi:10.1007/s10654-005-7835-x
- Knol MJ, VanderWeele TJ, Groenwold RHH, Klungel OH, Rovers MM, Grobbee DE. Estimating measures of interaction on an
  additive scale for preventive exposures. *Eur J Epidemiol* 2011;26:433-438. doi:10.1007/s10654-011-9554-9
- VanderWeele TJ. Reconsidering the denominator of the attributable proportion for interaction. *Eur J Epidemiol*
  2013;28:779-784. doi:10.1007/s10654-013-9843-6. Source for the two proportions and their attribution to Rothman,
  *Modern Epidemiology*, 1st ed., 1986.
- Rothman KJ, Keller AZ. The effect of joint exposure to alcohol and tobacco on risk of cancer of the mouth and
  pharynx. *J Chronic Dis* 1972;25:711-716. doi:10.1016/0021-9681(72)90006-9. The counts are taken from the `epiR`
  help page.
- Rothman KJ. The estimation of synergy or antagonism. *Am J Epidemiol* 1976;103:506-511.
  doi:10.1093/oxfordjournals.aje.a112252 (the S interval checked in `tests/test_measures.py`).
