# Reference results from the R package QCA (Adrian Dusa) for the test suite.
# Run: Rscript tests/fixtures/make_reference.R   (writes reference.json into the working directory)
suppressMessages(library(QCA)); library(jsonlite)
num <- function(x) if (is.null(x)) NULL else lapply(as.list(as.data.frame(x)), function(v) if (is.numeric(v)) signif(v, 10) else as.character(v))
ic <- function(i) list(terms = rownames(i$incl.cov), inclS = signif(i$incl.cov$inclS, 10), PRI = signif(i$incl.cov$PRI, 10), covS = signif(i$incl.cov$covS, 10), covU = suppressWarnings(signif(as.numeric(i$incl.cov$covU), 10)), sol = signif(as.numeric(i$sol.incl.cov[1, 1:3]), 10))
sols <- function(m) {
  one <- if (!is.null(m$IC$individual)) lapply(m$IC$individual, ic) else list(ic(m$IC))
  lapply(seq_along(m$solution), function(k) c(list(solution = as.list(m$solution[[k]])), list(ic = one[[min(k, length(one))]])))
}
solve <- function(d, y, neg, incl, pri, n, dir) {
  conds <- setdiff(names(d), y); out <- if (neg) paste0("~", y) else y
  r <- list(outcome = y, negated = neg, incl = incl, pri = pri, n = n, dir = as.list(dir))
  tt <- suppressWarnings(truthTable(d, outcome = out, conditions = conds, incl.cut = incl, pri.cut = pri, n.cut = n, show.cases = TRUE, complete = FALSE))
  t <- tt$tt; t <- t[t$OUT != "?" | t$n > 0, ]
  r$tt <- list(row = as.integer(rownames(t)), OUT = as.character(t$OUT), n = as.integer(t$n), incl = signif(as.numeric(t$incl), 10), PRI = signif(as.numeric(t$PRI), 10), cases = t$cases)
  r$complex <- tryCatch(sols(minimize(tt, details = TRUE)), error = function(e) NULL)
  p <- tryCatch(minimize(tt, include = "?", details = TRUE), error = function(e) NULL)
  if (!is.null(p)) r$parsimonious <- sols(p)
  i <- tryCatch(minimize(tt, include = "?", dir.exp = dir, details = TRUE), error = function(e) NULL)
  if (!is.null(i)) r$intermediate <- lapply(i$i.sol, function(m) list(c = as.list(m$c.sol), p = as.list(m$p.sol), models = sols(m), EC = as.integer(rownames(m$EC))))
  x <- d[, conds, drop = FALSE]; yv <- if (neg) 1 - d[[y]] else d[[y]]
  both <- cbind(x, setNames(1 - x, paste0("~", conds)))
  nec <- pof(both, yv, relation = "necessity")$incl.cov; suf <- pof(both, yv, relation = "sufficiency")$incl.cov
  r$nec <- list(terms = names(both), inclN = signif(nec$inclN, 10), RoN = signif(nec$RoN, 10), covN = signif(nec$covN, 10), inclS = signif(suf$inclS, 10), PRI = signif(suf$PRI, 10), covS = signif(suf$covS, 10))
  r
}
data(LF); data(LC); data(LR)
NF <- data.frame(A = c(.9,.7,.7,.7,.7,.1,.3,.7,.7,.9,.7,1), I = c(.7,.1,.3,.9,.9,.7,.9,.3,.3,.3,.7,.9), M = c(.3,.1,.1,.1,.3,.9,.1,.1,.7,.9,.9,.3), U = c(.7,.9,.9,.1,.3,.7,.7,.3,.9,1,.7,.1), W = c(.7,.7,.1,.9,.6,.9,.6,.9,.1,0,.3,1), row.names = c("AU","BE","DK","FR","DE","IE","IT","NL","NO","SE","UK","US"))
sets <- list(LF = LF, LC = LC, NF = NF); jobs <- list(); job <- function(...) jobs[[length(jobs) + 1]] <<- list(...)
five <- rep("1", 5); none <- rep("0", 5)
job("LF", "SURV", FALSE, 0.8, 0, 1, five); job("LF", "SURV", TRUE, 0.8, 0, 1, none); job("LF", "SURV", FALSE, 0.5, 0, 1, five); job("LF", "SURV", FALSE, 0.7, 0.6, 1, five)
job("LC", "SURV", FALSE, 0.9, 0, 1, five); job("LC", "SURV", TRUE, 0.9, 0, 1, none); job("NF", "W", FALSE, 0.8, 0, 1, rep("1", 4)); job("NF", "W", FALSE, 0.7, 0.5, 1, c("0", "-", "0", "0"))
set.seed(20261230)
for (q in 1:112) {
  k <- sample(2:7, 1, prob = c(1, 2, 3, 3, 2, 1)); m <- sample(if (k > 5) c(90, 200) else c(12, 20, 40, 90, 200), 1); crisp <- runif(1) < 0.12
  x <- as.data.frame(matrix(rbeta(k * m, 0.7, 0.7), m)); names(x) <- LETTERS[1:k]
  if (crisp) x <- as.data.frame(lapply(x, function(v) as.numeric(v > 0.5)))
  s <- function() { j <- sample(k, sample(1:min(3, k), 1)); do.call(pmin, lapply(j, function(i) if (runif(1) < 0.3) 1 - x[[i]] else x[[i]])) }
  y <- pmax(s(), s()); if (crisp) { f <- runif(m) < 0.04; y[f] <- 1 - y[f] } else y <- pmin(1, pmax(0, y + rnorm(m, 0, runif(1, 0.02, 0.25))))
  x <- as.data.frame(lapply(x, round, 2)); x[x == 0.5] <- 0.51; x$Y <- round(y, 2)
  sets[[paste0("r", q)]] <- x
  job(paste0("r", q), "Y", runif(1) < 0.3, sample(c(0.75, 0.8, 0.85, 0.9), 1), sample(c(0, 0, 0.5, 0.65, 0.75), 1), sample(c(1, 1, 1, 2, 3), 1), sample(c("1", "1", "0", "-"), k, replace = TRUE))
}
js <- function(x) as.character(toJSON(x, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
run <- function(i) { a <- jobs[[i]]; js(c(list(set = a[[1]]), tryCatch(do.call(solve, c(list(sets[[a[[1]]]]), a[-1])), error = function(e) list(error = conditionMessage(e))))) }
rest <- function() {
  cal <- list(); for (q in 1:14) { x <- round(rnorm(25, 50, 20), 1); t <- sort(round(quantile(x, c(.05, .5, .95)), 1)); if (q %% 2) t <- rev(t); cal[[q]] <- list(x = x, t = as.numeric(t), y = signif(calibrate(x, thresholds = as.numeric(t)), 10)) }
  js(list(QCA = as.character(packageVersion("QCA")), R = R.version.string, sets = lapply(sets, function(d) c(list(case = rownames(d)), as.list(d))), calibrate = cal, LR = c(list(case = rownames(LR)), as.list(LR)), LF_DEV = signif(calibrate(LR$DEV, thresholds = c(400, 550, 900)), 10)))
}
# With STEPS set, somebody else calls run() for each job
if (Sys.getenv("STEPS") == "") cat(sub("}$", "", rest()), ",\"runs\":[", paste(vapply(seq_along(jobs), run, ""), collapse = ",\n"), "]}", sep = "", file = "reference.json")
