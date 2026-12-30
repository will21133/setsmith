# Using Setsmith with an AI assistant

Setsmith includes a [Model Context Protocol](https://modelcontextprotocol.io) server. An assistant such as Claude can import a file, calibrate, run the analysis, check its robustness and write up the result, with the numbers coming from Setsmith's engine and not from the language model. You see the same project in the app and can check every step.

In the app, choose **Connect AI** and copy the configuration. From source:

```json
{
  "mcpServers": {
    "setsmith": { "command": "node", "args": ["/path/to/setsmith/mcp/main.ts"] }
  }
}
```

Then ask, for example:

> Create a Setsmith project from ~/Downloads/firms.xlsx. The outcome is growth; the conditions are digital capability (D1–D4), financing and policy support. Calibrate at 95, 50 and 5 percent.

> Which combinations lead to high growth? Check how robust they are and write the results section.

| Tool | What it does |
|---|---|
| `list_projects`, `create_project`, `get_project` | Projects, their sets and analyses |
| `import_data`, `describe_data` | Excel, CSV and SPSS files; summaries and percentiles for choosing anchors |
| `set_sets`, `remove_sets` | Calibration: anchors, percentiles, scales from several items, reversed items |
| `set_analysis`, `delete_analysis` | Outcome, conditions, expectations, thresholds, rows decided by hand |
| `necessity`, `nca` | Single necessary conditions; effect sizes and bottleneck levels |
| `truth_table`, `configurations` | Rows with cases and contradictions; paths with core and peripheral conditions |
| `robustness` | The analysis again with other thresholds and anchors |
| `report`, `export` | Text and tables; Word, Excel, R, SVG, CSV |

The assistant receives the names of variables and cases, summaries and results, never the raw values of your data.
