# Setsmith: from data to the configuration table

Which combinations of conditions lead to an outcome? Setsmith does fuzzy-set qualitative comparative analysis (**fsQCA**) from a spreadsheet to the ●/⊗ table of a paper, without code. Free, for Mac and Windows.

[**Use it in the browser**](https://will21133.github.io/setsmith/online/) · [**Download**](https://github.com/will21133/setsmith/releases/latest) · [中文](docs/README.zh-CN.md)

![The configuration table with core and peripheral conditions, next to the plot of the cases](docs/images/screenshot.jpg)

The usual way goes through several programs: calibrate in one, minimise in another, run NCA in R, and draw the circles of the configuration table by hand in Word. Here it is one window:

1. **Data.** Open Excel, CSV or SPSS. Items of a scale become one set through their mean, and an item that runs against the others is pointed out.
2. **Calibration.** Three anchors as percentiles or in your own units. The curve lies over your data, and you can drag the anchors.
3. **Necessity**, for every condition and its absence, and **NCA** with ceiling lines, effect sizes, permutation test and bottleneck table.
4. **Truth table.** Change a threshold and everything follows. Contradictory cases are shown by name.
5. **Configurations**: core and peripheral conditions, for the outcome and for its absence.
6. **Robustness.** The analysis is repeated with other thresholds and anchors. You see which paths survive.
7. **Report** in Word with text, all tables and plots; also Excel, PNG, SVG and an R script.

## Why not the program fsQCA?

[fsQCA](https://sites.socsci.uci.edu/~cragin/fsQCA/software.shtml) by Charles Ragin costs nothing either, and it is the program most papers name. Setsmith adds what comes before and after the solution: everything in one window, the configuration table with its circles made for you, NCA, a robustness check and a report in Word. Use fsQCA if a reviewer or supervisor asks for that program, or if you need its analytic induction or subset/superset analysis, which Setsmith does not have.

## Same numbers as R

97 problems (textbook data and random ones, 2 to 7 conditions) were solved with the R package QCA 3.25 and with Setsmith: calibration, necessity, truth tables, and the complex, parsimonious and intermediate solutions agree. So do NCA effect sizes, accuracy and ceiling lines with the package NCA 5.0.2 for 95 pairs of condition and outcome. The [reference values and the script](tests/fixtures) are here. For any analysis of your own, export the R script and compare. [How the numbers are checked](https://will21133.github.io/checks/), for all tools of this family.

Not compared with another program: the *p* value of NCA (a permutation test, so it varies a little with the random numbers), the robustness check and the exported files. They have tests of their own.

The program fsQCA places the outer anchors a little differently from R (log odds of ±3 instead of memberships of exactly 0.95 and 0.05). You can choose either on the calibration page. With the anchors of fsQCA, the memberships that Rihoux and Ragin (2009) published for the example come out to the last printed digit. The solutions of the program itself have not been compared one by one.

## What it cannot do

Multi-value QCA, temporal QCA, coincidence analysis, the indirect method of calibration, more than 12 conditions. The R packages can do much more if you are willing to write code.

It also cannot choose your conditions or anchors. Percentiles are easy, but reviewers ask for reasons; there is a field for them next to the anchors, and it goes into the report.

## Install

[Download](https://github.com/will21133/setsmith/releases/latest) `arm64.dmg` for a Mac with an M-series chip, `x86_64.dmg` for a Mac with Intel, or `x64-setup.exe` for Windows 10 or 11. For Linux there is a `.deb` (Ubuntu 22.04 or newer) and an `.AppImage`.

The first start brings a warning, because I have not bought a developer certificate. Mac: **System Settings → Privacy & Security → Open Anyway**. Windows: **More info → Run anyway**. The installers are built in public by [GitHub Actions](https://github.com/will21133/setsmith/actions) from the code here. It works offline and has no account. It goes online only when you ask it to check for a new version, and then it asks GitHub for the version number and nothing more.

## With an AI assistant

If you use Claude or another assistant that supports MCP, it can run the analysis with you. It sees the names of variables and cases, summaries and results, not the raw values, and the numbers come from Setsmith, not from the language model. [How to connect it](docs/ai-assistants.md). Everything works without one.

## FAQ

**Which thresholds should I use?** Common choices are a consistency of 0.8 or more, a PRI of 0.5 to 0.75, and as many cases per row as still keep 75 to 80% of all cases. Setsmith starts at 0.8, no PRI threshold and one case, and tells you when that does not suit your sample.

**A membership is exactly 0.5. What happens?** Such a case would belong to no row. Setsmith adds 0.001, as is common, and says how often it did. You can switch this off.

**Why do I get several solutions?** Sometimes the data fit more than one equally well. Setsmith lists them all and lets you choose; name the others in your paper.

## Running from source

Node.js 22.18 or newer.

```bash
git clone https://github.com/will21133/setsmith.git
cd setsmith && npm install
npm run app     # opens in your browser
npm test
```

## How it was made

I am a student and wrote this with a lot of help from AI coding tools. The results are not taken on trust: calibration, necessity, truth tables, the three solutions and the ceiling lines and effects of NCA are tested against R. What is not is listed [above](#same-numbers-as-r).

## Related tools

From the same author, all free and open source ([website](https://will21133.github.io)): [Semsmith](https://github.com/will21133/semsmith) (structural equation models) · [Plotsmith](https://github.com/will21133/plotsmith) (scientific figures and curve fitting) · [Qualsmith](https://github.com/will21133/qualsmith) (interviews and qualitative coding) · [Powersmith](https://github.com/will21133/powersmith) (sample size and power) · [DOEsmith](https://github.com/will21133/doesmith) (design of experiments) · [Effismith](https://github.com/will21133/effismith) (efficiency analysis, DEA) · [Tidysmith](https://github.com/will21133/tidysmith) (data cleaning) · [Tracesmith](https://github.com/will21133/tracesmith) (numbers from chart images).

## Licence

GPL-3.0-or-later. To cite Setsmith, use the [citation file](CITATION.cff). The example data are the interwar democracies of Rihoux and Ragin (2009), *Configurational Comparative Methods*.
