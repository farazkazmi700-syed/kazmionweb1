# Design tokens

Use semantic tokens across Tailwind, Radix components, charts and system messages.

| Role | Light | Dark |
|---|---|---|
| Canvas | `#F3F7F5` | `#101815` |
| Surface | `#FFFFFF` | `#19241F` |
| Text | `#172A22` | `#F1F7F3` |
| Muted text | `#4C6258` | `#A9BFB3` |
| Primary | `#205D45` | `#98E6B8` |
| On primary | `#FFFFFF` | `#10261A` |
| Focus | `#205D45` | `#98E6B8` |
| Control border | `#647C6F` | `#8DA99A` |
| Danger text | `#9B2C2C` | `#FFACA7` |
| Warning text | `#765017` | `#F0CB83` |
| Success text | `#205D45` | `#98E6B8` |

- Type uses Inter with system sans-serif fallback. Use 12/16 px metadata, 14/20 labels, 16/24 body, 20/28 section titles, 28/36 page titles and 40/48 display. Use tabular numerals for metrics.
- Space uses an 8 px grid with 4 px for compact optical adjustments and 8, 16, 24, 32, 40, 48 and 64 px for layout. Radius uses 6, 10, 16 and pill. Elevation uses `0 2px 8px #0D1F1614` and `0 12px 32px #0D1F1626`.
- Default to system theme and persist explicit user choice. Use a 2 px focus outline with a 2 px offset. Provide text labels, accessible names for icon controls and patterns or labels in charts. Honor reduced motion.
- Require WCAG 2.1 AA minimum contrast of 4.5:1 for normal text and 3:1 for meaningful visuals and control boundaries. Test component states in Phase 1.
