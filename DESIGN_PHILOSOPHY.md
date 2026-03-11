# AXIOM — Design Philosophy

## The Hard-to-Vary Test

Every design choice in AXIOM must pass one test: if you changed it, would the experience get worse? If the answer is no, the choice is decorative and should be removed. If the answer is yes, the choice is load-bearing and must be defended.

This document defines the load-bearing design choices and why each one is necessary.

---

## Design Identity: "Focused Calm"

AXIOM is a cognitive performance tool for adults in a high-stakes sprint. It is not edutainment. It is not a game. It is closer in spirit to a flight simulator or a chess analysis board than to Duolingo or Khan Academy.

The emotional register is: **focused calm under pressure**. The tool should feel like entering a clean, well-lit room with nothing in it except your work. No distractions. No mascots. No confetti. No streak flames. Just you, the question, and the feedback.

The design language borrows from three reference points:
1. **MonkeyType** — typing test tool. Dark, minimal, the interface disappears during the activity. The data visualization afterward is the reward.
2. **Linear** — project management. Clean information density. Keyboard-first. Feels fast and intentional.
3. **Chess.com analysis board** — dense information (the position, the evaluation bar, the move list) organized so nothing competes for attention.

What we explicitly reject:
- Duolingo's cartoon gamification (streaks, hearts, animations, sound effects)
- Kaplan/Princeton Review's cluttered commercial aesthetic (banners, upsells, progress bars everywhere)
- Generic SaaS dashboards with rounded cards and gradient backgrounds

---

## Color System

### Why Dark Mode Default

You will stare at this tool for 45-60 minutes per session. Light text on dark background reduces eye strain during sustained focus. Every serious performance tool (code editors, trading terminals, audio workstations) defaults to dark for this reason.

Dark mode is not an option. It is the default. Light mode exists but is secondary.

### The Palette

```
Background layers (dark → lighter):
  bg-primary:    #0D0F11  — the void. Where the question lives.
  bg-secondary:  #161A1E  — panels, cards, sidebar.
  bg-tertiary:   #1E2328  — hover states, active elements.
  bg-elevated:   #262B31  — modals, dropdowns, tooltips.

Text:
  text-primary:   #E8EAED  — question text, primary content. High contrast.
  text-secondary: #9AA0A8  — labels, metadata, secondary info.
  text-muted:     #5C6370  — disabled states, hints.

Accent — "Axiom Blue":
  accent:         #4A9EF5  — primary actions, selected states, links.
  accent-hover:   #6BB3FF  — hover state.
  accent-subtle:  #4A9EF520 — very low opacity for backgrounds.

Semantic:
  correct:        #34D399  — emerald green. Correct answers, mastery gains.
  correct-bg:     #34D39915 — subtle green wash behind correct feedback.
  incorrect:      #F87171  — soft red. Wrong answers, regression alerts.
  incorrect-bg:   #F8717115 — subtle red wash behind incorrect feedback.
  warning:        #FBBF24  — amber. Due reviews, approaching deadlines.
  
Star ratings (mastery visualization):
  star-empty:     #2A2F35  — unfilled star (barely visible, doesn't demand attention)
  star-1:         #F87171  — beginner (red — needs work)
  star-2:         #FB923C  — developing (orange)
  star-3:         #FBBF24  — proficient (amber)
  star-4:         #34D399  — advanced (green)
  star-5:         #4A9EF5  — expert (axiom blue — mastery achieved)
```

### Why This Palette

- **The background is near-black, not pure black.** Pure black (#000) creates too much contrast with text and causes halation (optical blurring at edges). #0D0F11 is dark enough to feel immersive but not harsh.
- **The accent is a single blue.** One accent color, used consistently, is instantly recognizable. Blue conveys competence, trust, and focus. Not playful (orange), not urgent (red), not corporate (navy).
- **Correct/incorrect are soft, not saturated.** You will see these colors hundreds of times. Saturated neon green and red are aggressive and tiring. Emerald green (#34D399) and soft red (#F87171) are legible but not stressful.
- **Star colors form a traffic-light gradient** from red (beginner) through amber (proficient) to green (advanced) to blue (expert). The progression is intuitive without explanation. The blue at the top is aspirational — it matches the accent color, so "expert" and "active/selected" share the same visual language.

---

## Typography

### The Typeface: Inter

Inter is the only correct choice for this tool. It was designed for computer screens, optimized for readability at small sizes, has excellent math character support, and is free. Its x-height is tall, making it legible at body sizes on both desktop and mobile.

We do NOT use a serif font. Serifs are for reading long-form prose. GRE questions are short, dense, and require rapid parsing. Sans-serif is faster to scan.

We do NOT use a monospace font for general text. Monospace is for code and numeric entry fields only.

```
Hierarchy:
  Display/Hero:    Inter, 28px, weight 600, letter-spacing -0.02em
  H1 (page title): Inter, 22px, weight 600, letter-spacing -0.01em
  H2 (section):    Inter, 18px, weight 600
  H3 (card title): Inter, 16px, weight 600
  Body:            Inter, 15px, weight 400, line-height 1.6
  Question text:   Inter, 16px, weight 400, line-height 1.7  ← slightly larger, more breathing room
  Answer choices:  Inter, 15px, weight 400
  Caption/meta:    Inter, 13px, weight 400, text-secondary color
  Monospace:       JetBrains Mono, 14px — only for numeric entry and math expressions
```

### Why This Hierarchy

- **Question text is 16px with 1.7 line height.** This is the most-read text in the entire app. It must be effortless to read. One extra pixel of font size and generous line height reduce cognitive load measurably over a 45-minute session.
- **Answer choices are 15px, one step down.** They're subordinate to the question. The visual hierarchy tells your eye: read the question first, then scan the choices.
- **Everything else is subordinate to these two.** Page titles, section headers, and metadata are navigational scaffolding, not content. They should be visible but not competing with the question.

---

## Layout Principles

### The Golden Rule: One Thing on Screen

During a drill or test, the ONLY thing on screen is the current question. No sidebar. No mastery grid. No progress dashboard. No timer (unless it's a timed checkpoint). Just:

```
┌──────────────────────────────────────────────┐
│                                              │
│  [Mini Drill: Probability — Difficulty 3]    │  ← tiny, muted header
│                                              │
│  Question 3 of 6                ● ● ● ○ ○ ○ │  ← minimal progress dots
│                                              │
│  ─────────────────────────────────────────── │
│                                              │
│  If a fair coin is flipped 3 times, what     │
│  is the probability of getting exactly        │
│  2 heads?                                    │
│                                              │
│    ○  A) 1/8                                 │
│    ○  B) 1/4                                 │
│    ○  C) 3/8                                 │
│    ○  D) 1/2                                 │
│    ○  E) 5/8                                 │
│                                              │
│                         [ Submit Answer ]     │
│                                              │
└──────────────────────────────────────────────┘
```

Nothing else. The question occupies the center of the viewport. Answer choices have generous click/tap targets. The submit button is the only action available.

### Why

Cognitive load theory. Working memory is limited. Every visible UI element that isn't the question competes for attention. During a drill, your entire working memory budget should go to solving the problem. A sidebar showing your mastery grid is not helpful while you're trying to compute a probability. It's a distraction that degrades performance.

The mastery grid, the progress charts, the analytics — those exist on the dashboard, which you see between sessions. The drill screen is sacred space.

### The Feedback Moment

After submitting an answer, the screen transforms. This is the most important UX moment in the entire app. Learning happens here, not during the question.

**If correct:**
```
┌──────────────────────────────────────────────┐
│                                              │
│  ✓  Correct                                  │  ← emerald green, subtle bg wash
│                                              │
│  [The question, with correct answer          │
│   highlighted in green]                      │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │  Strategy Note                       │    │  ← only if strategy_note exists
│  │  For coin flip problems, use the     │    │
│  │  binomial formula: C(n,k) × p^k ×   │    │
│  │  (1-p)^(n-k). For 2 heads in 3      │    │
│  │  flips: C(3,2) × (1/2)^3 = 3/8.     │    │
│  └──────────────────────────────────────┘    │
│                                              │
│                            [ Next Question ] │
│                                              │
└──────────────────────────────────────────────┘
```

Brief. Affirming. Strategy note only if it exists. Move on quickly.

**If incorrect:**
```
┌──────────────────────────────────────────────┐
│                                              │
│  ✗  Incorrect                                │  ← soft red, subtle bg wash
│                                              │
│  [The question, with YOUR answer marked red  │
│   and correct answer marked green]           │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │  Why C (3/8) is correct:             │    │
│  │  There are 2^3 = 8 equally likely    │    │
│  │  outcomes. The outcomes with exactly  │    │
│  │  2 heads are HHT, HTH, THH = 3.     │    │
│  │  So P = 3/8.                         │    │
│  └──────────────────────────────────────┘    │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │  Why you picked D (1/2):             │    │  ← addresses YOUR specific error
│  │  1/2 is the probability of heads on  │    │
│  │  a single flip. A common mistake is  │    │
│  │  to confuse the single-event         │    │
│  │  probability with the compound       │    │
│  │  event probability.                  │    │
│  └──────────────────────────────────────┘    │
│                                              │
│  ▸ Why A is wrong  ▸ Why B is wrong          │  ← collapsed, expandable
│  ▸ Why E is wrong                            │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │  Strategy Note                       │    │
│  │  When you see "exactly k out of n"   │    │
│  │  in a probability question, think    │    │
│  │  combinations immediately.           │    │
│  └──────────────────────────────────────┘    │
│                                              │
│                            [ Next Question ] │
│                                              │
└──────────────────────────────────────────────┘
```

### Why This Feedback Design

1. **Your wrong answer is explained first.** The most important information is why YOUR reasoning was wrong, not just what the right answer is. This is the "targeted misconception correction" that drives actual learning.
2. **Other wrong answers are collapsed.** Available if you want them, but not cluttering the screen. Most of the time you only care about the one you picked.
3. **Strategy note is always last.** It's the generalizable takeaway — the pattern you should recognize next time. It's the meta-learning moment.
4. **No animations. No sound effects.** The green/red color shift is sufficient feedback. A bouncing checkmark or a sad trombone would break focus and feel condescending to adult users.

---

## The Dashboard

The dashboard is where delight lives. The drill screen is austere by design. The dashboard is where you see your progress, feel your improvement, and get motivated for the next session.

### Layout

```
┌───────────────────────────────────────────────────────────────┐
│  AXIOM                                          [Ife] [⚙]   │
├───────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────────────┐  ┌────────────────────────────┐ │
│  │  Estimated Score         │  │  Session Streak            │ │
│  │                          │  │                            │ │
│  │    318 → 340             │  │  7 days · 142 questions    │ │
│  │    ████████░░ 93%        │  │  ░░░░░░░                   │ │
│  │    Q: 162  V: 156        │  │  M T W T F S S            │ │
│  │                          │  │                            │ │
│  │  Test in 22 days         │  │                            │ │
│  └─────────────────────────┘  └────────────────────────────┘ │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  Recommended Next                                       │ │
│  │                                                         │ │
│  │  📊 Mini Drill: Probability  ★★☆☆☆  Difficulty 3      │ │
│  │  You've been getting these wrong — let's fix that.      │ │
│  │                                                         │ │
│  │  [ Start Drill ]    [ Choose Different ]                │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  Mastery Map                                            │ │
│  │                                                         │ │
│  │  QUANT                                                  │ │
│  │  ┌─────────────────────────────────────────────────┐   │ │
│  │  │ Integers    ★★★★☆ │ Equations   ★★★★☆        │   │ │
│  │  │ Fractions   ★★★☆☆ │ Inequalities★★★☆☆        │   │ │
│  │  │ Percents    ★★☆☆☆ │ Functions   ★★☆☆☆        │   │ │
│  │  │ Ratios      ★★★☆☆ │ Coord. Geo  ★★★☆☆        │   │ │
│  │  │ Exponents   ★★★★☆ │ Word Probs  ★☆☆☆☆        │   │ │
│  │  │ Num. Props  ★★☆☆☆ │                           │   │ │
│  │  │─────────────────────────────────────────────────│   │ │
│  │  │ Triangles   ★★★☆☆ │ Desc. Stats ★★★☆☆        │   │ │
│  │  │ Circles     ★★☆☆☆ │ Probability ★★☆☆☆        │   │ │
│  │  │ Quads       ★★★☆☆ │ Counting    ★★★☆☆        │   │ │
│  │  │ Polygons    ★★★☆☆ │ Distrib.    ★★☆☆☆        │   │ │
│  │  │ 3D Geo      ★★★☆☆ │ Data Interp ★☆☆☆☆        │   │ │
│  │  └─────────────────────────────────────────────────┘   │ │
│  │                                                         │ │
│  │  VERBAL                                                 │ │
│  │  ┌─────────────────────────────────────────────────┐   │ │
│  │  │ TC 1-blank  ★★★☆☆ │ Main Idea   ★★★★☆        │   │ │
│  │  │ TC 2-blank  ★★★☆☆ │ Detail      ★★★★☆        │   │ │
│  │  │ TC 3-blank  ★★☆☆☆ │ Inference   ★★☆☆☆        │   │ │
│  │  │ Sent. Equiv ★★★★☆ │ Function    ★★★☆☆        │   │ │
│  │  │                    │ Str./Weak.  ★★☆☆☆        │   │ │
│  │  │                    │ Author Persp★★★☆☆        │   │ │
│  │  └─────────────────────────────────────────────────┘   │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
│  Quick Actions                                                │
│  [ Vocab Review (42 due) ] [ Checkpoint Test ] [ Analytics ]  │
│                                                               │
└───────────────────────────────────────────────────────────────┘
```

### The Mastery Map is the Product

The mastery map is the central visual of AXIOM. It's the first thing you see. It's the thing that makes you want to come back. Every star that changes color represents real cognitive improvement. The map should feel like a garden you're cultivating, or a territory you're conquering. Not through flashy animations, but through the quiet satisfaction of watching empty stars fill with color.

**Interaction:** Each cell in the mastery map is clickable. Clicking a cell opens a detail view:
- Current accuracy, attempts, learning speed
- Recent question history on that subtopic
- Direct "Start Drill" button for that specific subtopic
- Graph of accuracy over time for that subtopic

This makes the mastery map the primary navigation tool. You see a red cell, you click it, you drill it.

### Delight Through Information Density

The dashboard is dense but not cluttered. Every number visible is actionable. The estimated score isn't decoration — it updates after every checkpoint and gives you a real signal about where you stand. The "Test in X days" countdown creates urgency. The session streak creates accountability. The "Recommended Next" card removes the cognitive load of deciding what to do.

The delight is in the data. Watching your estimated score climb from 309 to 318 to 325 over two weeks is more satisfying than any animation. Seeing a subtopic go from ★☆☆☆☆ to ★★★☆☆ after three focused drills is a dopamine hit that no gamification can match because it's real progress.

---

## Interaction Patterns

### Keyboard-First

Every action in AXIOM should be available via keyboard:

```
During questions:
  A/B/C/D/E  — select answer choice
  Enter      — submit answer / next question
  Space      — expand explanation

During dashboard:
  D          — start recommended drill
  V          — start vocab review
  C          — start checkpoint test
  /          — search topics
```

Keyboard shortcuts are not just a convenience feature. They eliminate the hand-movement overhead of mousing to buttons, which adds up over hundreds of questions. Serious users of any tool (Vim, Excel, Figma) use the keyboard. AXIOM should reward that behavior.

### Transitions

All page transitions are **instant cuts**, not animated slides. When you click "Next Question," the next question appears immediately. No sliding. No fading. No 300ms ease-in-out. Speed is respect.

The only animations in the entire app:
1. **Star rating changes**: when a star upgrades (e.g., ★★☆ → ★★★), the new star fades in over 400ms. This is the ONE moment of delight animation. It's earned.
2. **Progress dots**: during a drill, the next dot fills in after submitting. Simple, 200ms.
3. **Score counter**: on the dashboard, when estimated score updates after a checkpoint, it counts up/down to the new number over 600ms. Satisfying.

Nothing else moves. The app is still. The movement is in your mind, not on the screen.

---

## Mobile Considerations

AXIOM must work on mobile. Users will drill during commutes, waiting rooms, and breaks. The core question experience translates naturally: one question per screen, full-width answer choices with generous tap targets (minimum 48px height), submit button anchored to bottom.

The mastery map on mobile becomes a scrollable vertical list instead of a grid. Each subtopic shows as a row with its star rating. Tapping opens the detail/drill view.

Vocab review is particularly well-suited to mobile: flashcard swipe interface (swipe right = know, swipe left = don't know).

---

## What We Are NOT Building

1. **No onboarding tutorial.** The tool is self-explanatory. You log in, you take a diagnostic, you get a mastery map, you drill. If the tool needs a tutorial, the tool is too complicated.
2. **No social features.** No leaderboards, no friend comparisons, no "share your progress." This is personal training, not a social network.
3. **No achievement badges.** Mastery stars ARE the achievement system. They represent real knowledge, not arbitrary milestones.
4. **No daily push notifications.** If the tool is good, you'll open it. If it's not, no notification will save it.
5. **No "fun facts" or motivational quotes.** The tool respects your time. Every second spent on anything other than drilling is waste.

---

## Summary of Hard-to-Vary Choices

| Choice | Why It's Load-Bearing |
|--------|----------------------|
| Dark mode default | 45-60 min sessions; eye strain reduction is measurable |
| Single accent color (blue) | One color = instant recognition, no decision fatigue |
| Question screen has no sidebar | Cognitive load theory: every non-question element degrades performance |
| Feedback shows YOUR error first | Learning happens through misconception correction, not just seeing the right answer |
| Other wrong answers are collapsed | Reduces visual noise; you rarely care about answers you didn't pick |
| Stars use red→amber→green→blue gradient | Traffic light metaphor is instantly intuitive, no legend needed |
| Keyboard shortcuts for all actions | Hundreds of questions × mouse movement overhead = significant time loss |
| Instant page transitions (no animation) | Speed is respect; animation during cognitive work is friction |
| Star change is the ONE animation | The single moment of visual delight, earned through real improvement |
| No gamification beyond mastery stars | Real progress is more motivating than artificial rewards; adults don't need streaks |
| Mastery map is clickable navigation | See weakness → click it → drill it. Zero steps between insight and action |
| Dense dashboard, sparse drill screen | Two modes: reflect/plan (dashboard) and focus/perform (drill). Don't mix them |
| Inter typeface | Designed for screens, excellent at small sizes, strong math character support, free |
| Mobile-first question layout | Users will drill on commutes; tap targets and single-column layout serve both contexts |
