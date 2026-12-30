// Makes nca.json with the R package NCA inside webR (R in Node.js), for computers without R:
//   npm install webr && node make_nca.mjs
// The package's database (RSQLite) and purity functions do not load in webR; they are replaced by empty ones, the calculations are untouched.
import { WebR } from 'webr';
import { writeFileSync } from 'node:fs';
const w = new WebR({ interactive: false });
await w.init();
await w.installPackages(['NCA', 'jsonlite', 'QCA'], { quiet: true });
const shelter = await new w.Shelter();
const run = async (code) => (await shelter.captureR(code, { withAutoprint: true, captureStreams: true, captureConditions: false })).output.map((o) => o.data).join('\n');
console.log(await run(`p <- find.package("NCA"); packageDescription("NCA")$Version; list.files(file.path(p, "data")); e <- new.env(parent = globalenv()); lazyLoad(file.path(p, "R", "NCA"), envir = e); for (n in ls(e, all.names = TRUE)) if (is.function(e[[n]])) environment(e[[n]]) <- e; for (k in c("quantreg","lpSolve","KernSmooth","truncnorm","gplots","ggplot2","plotly","iterators","foreach","doParallel","parallel","stats","utils","graphics")) try(suppressMessages(suppressWarnings(library(k, character.only = TRUE)))); e$p_cluster_cleanup <- function(...) NULL; for (n in c("dbConnect","dbDisconnect","dbWriteTable","dbExecute","dbGetQuery","dbSendQuery","dbReadTable","dbListTables","dbAppendTable","SQLite","dbClearResult")) e[[n]] <- function(...) NULL; d <- new.env(); for (f in c("nca.example", "nca.example2")) load(file.path(p, "data", paste0(f, ".RData")), envir = d); ls(d); for (n in ls(d)) { cat(n, dim(get(n, d)), "\\n") }; head(get(ls(d)[1], d), 3)
e$p_purity_metrics <- function(...) NULL; one <- function(x, scope) { n <- ncol(x); sc <- e$p_scope(1:(n-1), scope); cl <- e$p_validate_clean(x, 1:(n-1), n); bd <- e$p_bottleneck_data(cl$x, cl$y, sc, FALSE, c("ce_fdh","cr_fdh"), "actual", "percentage.range", 10, NULL, 0)
 lapply(1:(n-1), function(k) { ld <- e$p_create_loop_data(cl$x, cl$y, sc, e$p_validate_flipx(1:(n-1), FALSE), FALSE, k, 0.95, NULL); a <- e$p_nca_wrapper("ce_fdh", ld, bd, 1); ld$ce_fdh_ceiling <- a$ceiling; ld$ce_fdh_peers <- a$peers; b <- e$p_nca_wrapper("cr_fdh", ld, bd, 1)
  f <- function(m) list(effect = signif(as.numeric(m$effect), 10), slope = signif(as.numeric(m$slope), 10), intercept = signif(as.numeric(m$intercept), 10), accuracy = signif(as.numeric(m$accuracy), 10), need = as.character(m$bottleneck[, 1])); list(ce = f(a), cr = f(b), peers = if (is.null(a$peers)) NULL else unname(as.matrix(a$peers))) }) }
out <- list(NCA = packageDescription("NCA")$Version, sets = list()); add <- function(x, scope = NULL) { r <- tryCatch(one(x, scope), error = function(z) conditionMessage(z)); if (is.character(r)) cat("failed", r, "\\n") else out$sets[[length(out$sets) + 1]] <<- list(data = unname(as.list(x)), scope = scope, results = r) }
add(d$nca.example); add(d$nca.example2); set.seed(4); for (q in 1:30) { m <- sample(c(15, 30, 80, 200), 1); x <- round(matrix(rbeta(3 * m, .8, .8), m), 2); y <- round(pmin(1, pmax(0, pmin(x[,1], x[,2] + .3) * runif(m, .3, 1.05))), 2); add(data.frame(x, y), if (q %% 2) NULL else c(0, 1, 0, 1)) }
write(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"), "nca.json"); length(out$sets); str(out$sets[[1]]$results[[1]])`));
writeFileSync(new URL('./nca.json', import.meta.url), Buffer.from(await w.FS.readFile('/home/web_user/nca.json')));
process.exit(0);
