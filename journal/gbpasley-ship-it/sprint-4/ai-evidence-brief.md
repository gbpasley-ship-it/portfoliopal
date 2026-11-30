# AI evidence brief: Sprint 4

*AI evidence brief, prepared by Claude Code on November 30, 2026, from the Perch git history and project notes. Per the Build Journal guide, keep this separate from your journal. It is source material, not your reflection.*

Course rules this follows (Build Journal guide, jweath.com/entr/5000/assignments/build-journal/):
- Journals are owed for **Sprint 3 and Sprint 4 only** ("No earlier journals are owed").
- The reflection must be **human-written**. AI may point to an unclear sentence, but "it must not write or polish your reflective prose for you."
- Structure: **Hypothesis → Build → Measure → Learn**, plus something you personally verified about the AI/technical work, your answer to the assistant's learning question, what's still muddy, feedback you used or questioned, and your next goal. 300–500 words often suffices.
- Link to **exact versions** (full commit SHAs), not `main`.
- Submit by committing `journal/<your-id>/<sprint>/reflection.md`, then opening one GitHub issue per sprint titled `Learning journal: <your name> — <sprint>`, verifying the links, and closing the issue as your receipt.
- Due dates on the guide: Sprint 3 was **Tue Nov 3**, Sprint 4 was **Thu Nov 19**.

---

## Sprint 4 (Tue Nov 3 to Thu Nov 12) and Demo Day prep (to Nov 17)

**No code commits are dated inside Nov 3–12.** The next commits are Nov 15–16. Sprint 4 work was product and marketing work that lives outside the repository. I don't have exact dates for those items; please fill them in from your own records.

**Exact version for Sprint 4 / Demo Day:** `f554f5d9e86d88c58583ee7b1cf9807ed4efcaa0` (Nov 16, the state shown at Demo Day)
https://github.com/gbpasley-ship-it/portfoliopal/tree/f554f5d9e86d88c58583ee7b1cf9807ed4efcaa0

### What was done (dates to confirm)
- Class materials sent to the professor: logo files, tech-stack summary, 5 product screenshots.
- Design exploration for an **investor-level setting** (Beginner / Intermediate / Expert): mockups on a design canvas. Not built.
- **Demo video:** brief written for an AI video tool, then the video produced from scripted screen recordings: 16:9, vertical and 15-second cuts. Narration first planned as your own voice, then an AI voice (Higgsfield), then changed to a second voice. Pacing tightened. "No account" removed because Google login was coming. The opening line was changed to "If your portfolio lost 10% tomorrow, would you know what caused it or why?" The chart scene was changed to show green timeframes.
- **Nov 15** `83ae9db`: import review dialog fixed on phones (it overflowed the screen).
- **Nov 16** `ec5194a`: optional Google sign-in with cloud sync. The portfolio follows a user across devices, asks which copy to keep when two devices disagree, and offers account deletion.
- **Nov 16** `f554f5d`: plain-English privacy policy page, required by Google before publishing sign-in. The Google sign-in app was published so anyone can sign in.
- Elevator pitch written for the class presentation.

### Evidence you have
- **Users asked for their portfolio on more than one device,** which reversed the original "no accounts" privacy stance. Name who asked, and how many.
- You tested Google sign-in in your own browser ("it works").
- Marketing judgment: a demo that shows the portfolio down sends the wrong message, so you changed the chart scene to green timeframes.

### Prompts for your reflection (answer in your own words)
- **Hypothesis:** going into Demo Day, what did you think would convince an audience? What did you think users would trade for convenience (accounts vs. privacy)?
- **Measure:** reactions at the Nov 5 dress-rehearsal pin-up and at Demo Day on Nov 17. What did people ask or misunderstand?
- **Learn:** why did you move from "no account" to optional sign-in? What did adding accounts cost? (Privacy policy, a database, Google's publishing rules.)
- **AI/technical, personally verified:** what did you check yourself? Examples: sign-in on your own browser, the video's voice and pacing, the privacy policy matching what the app actually does.
- **Muddy:** for example, whether anyone will use the investor-level setting, or how Perch could ever make money without the business-model problems in your research.
- **Feedback used or questioned,** and your **next goal**.
