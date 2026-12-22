---
title: "DecompGym: LLM Agents for Decomposition Algorithms"
excerpt: "<i>2026 — arXiv:2610.38175</i>"
collection: portfolio
area: mlxopt
date: 2026-10-28
---

Benders decomposition and column generation are workhorses for large optimization problems, but they are hard to implement correctly: cuts, columns, and dual values must pass cleanly between a master problem and its subproblems. Can today's LLM coding agents build such solvers on their own?

**DecompGym** (with Sikai Cheng, Tinghan Ye, Arnaud Deza, Xiaonan Qi, Miao Li, and Litong Liu) is a benchmark of 81 instances from nine problem families, five for Benders decomposition and four for column generation. An agent must write a solver for the prescribed method that runs within 60 seconds, is numerically feasible, passes a method audit by an LLM judge that reads its code, and reaches an objective within 1% of the optimum.

**Key ideas:**
- Test whether agents implement the prescribed decomposition method, not only whether they output a good answer
- Evaluate 12 GPT, Claude, and Gemini models running in coding-agent tools
- Compare independent regeneration with reflection, which first diagnoses the failure, over up to ten attempts

[Paper on arXiv](https://arxiv.org/abs/2610.38175)
