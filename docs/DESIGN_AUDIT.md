# Design audit (rc.3, iPhone size, both themes) — 2026-12-02

Reviewed from rendered screenshots at 393 × 852 on fictional demo data (Today, Health, Training, Nutrition, Progress,
Settings, onboarding, sleep, weight, routines, goals). Accessibility checks pass; this is about visual quality.

## What works
- Clear large titles, generous touch targets, consistent tab bar, both themes legible.
- Honest data: missing values are "—", estimates are labelled.

## Problems
1. **Too many equal cards.** Almost everything is the same rounded glass card with the same shadow and padding, so
   nothing leads; the eye has no entry point. Health and Training are stacks of card-rows with chevrons.
2. **Crowded headers.** Today starts with an eyebrow, a title, three icon buttons, a date pill and a sync pill before
   any content: five controls competing for the first glance.
3. **Three rings with three different scales drawn identically** (recovery %, sleep score, load 0–21). They read as
   comparable when they are not.
4. **Type scale drift.** Sizes from 10 to 34 px with many steps in between (11, 12, 12.5, 13, 14, 15, 16) and three
   grey levels; secondary text at 12 px grey is hard to read outdoors.
5. **Glass that does not read as glass.** On dark the cards look grey; on light they look white with a shadow. The
   ambient light behind them is barely visible, so the blur costs performance without adding depth.
6. **Accent colour without meaning.** Coloured left rails on Health rows, coloured icon squares, coloured rings and
   chips use colour decoratively; colour should mean a domain (recovery, sleep, load) or a state.
7. **Weight logging card** packs a stepper, a Save button and three small links ("Not logged yet today", "Other day or
   note", "Trend") into one line set; the links collide at narrow widths.
8. **Settings mixes daily preferences with technical status** (server, data streams, sync internals); Personalize sits
   far down.
9. **Charts are small and isolated**; few pages show a trend at a glance, and axes and labels vary per chart.
10. **Whitespace is uneven**: large gaps between sections, tight spacing inside cards.

## Direction
Three concepts on identical fictional data (A premium analytics, B native iPhone, C fitness companion) are prototyped
for the owner's choice. No direction is chosen until the owner decides; a design system follows from the choice.
