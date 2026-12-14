# CBR Engine — UI engineering rules

## Pointer and cursor interactions

- Never use React `useState` to track pointer or mouse coordinates.
- Cursor-reactive DOM elements (magnetic buttons, 3D tilts, trailing pointers, draggable comparisons) use `useMotionValue` and `useSpring` from `motion/react`, or `gsap.quickTo`, so updates stay outside React's render cycle and run at 60–120fps.
- Spotlight hover borders and radial glows update the CSS custom properties `--mouse-x` and `--mouse-y` from `onPointerMove`, throttled with `requestAnimationFrame`.
- Guard custom cursor effects behind `@media (pointer: fine)` and `prefers-reduced-motion`, so touch devices and reduced-motion settings get the plain version.

## Project conventions

- Design system: `@astryxdesign/core` with the `@astryxdesign/theme-neutral` theme and StyleX. Run `npx @astryxdesign/cli docs` for component reference before writing new UI.
- The Tailwind palette in `tailwind.config.ts` (`ink`, `panel`, `edge`, `neon`) is the existing app look; new landing UI uses it until the Astryx theme is wired in.
- Accessibility: every interactive element needs a visible `:focus-visible` state and an accessible name.
- Verify UI changes in the browser at 1280×800 and 375×812 before reporting them done.
