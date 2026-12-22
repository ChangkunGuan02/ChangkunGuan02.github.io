---
title: "DecompGym: Benchmarking LLM Agents on Designing Decomposition Algorithms"
collection: publications
permalink: /publication/2026-decompgym/
excerpt: 'A benchmark of 81 instances from nine problem families that tests how well LLM coding agents design and implement Benders decomposition and column generation solvers, and how they fail.'
date: 2026-10-28
venue: 'arXiv preprint arXiv:2610.38175'
paperurl: 'https://arxiv.org/abs/2610.38175'
citation: 'Sikai Cheng, Tinghan Ye, Arnaud Deza, Xiaonan Qi, Miao Li, Litong Liu, <b>Changkun Guan</b>. &quot;DecompGym: Benchmarking LLM Agents on Designing Decomposition Algorithms.&quot; <i>arXiv preprint arXiv:2610.38175</i>, 2026.'
---

Benders decomposition and column generation solve large optimization problems by passing cuts, columns, and dual values between a master problem and subproblems, and they are hard to implement correctly. Large language models now automate parts of algorithm design, which points toward agents that build decomposition solvers for new problems.

**DecompGym** studies how well current coding agents design and implement these two algorithms, and how they fail. It contains 81 instances from nine problem families (five Benders, four column generation). For each instance, an agent writes a solver for a prescribed method, and the solver must run within 60 seconds, pass a feasibility check and a method audit by an LLM judge that reads its code, and reach an objective within 1% of the stored optimum.

The paper evaluates 12 GPT, Claude, and Gemini models running in coding-agent tools, and compares independent regeneration with reflection over up to ten attempts.

[Paper on arXiv](https://arxiv.org/abs/2610.38175)
