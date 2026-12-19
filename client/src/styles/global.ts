/*
 * The fixed order of the stylesheets every Writing page loads. App.tsx imports this module before
 * anything else, and so does ./staff.ts, so these four always come first and always in this order:
 *
 *   index.css > polish.css > astryx.css > aienglishwise-theme.css
 *
 * The theme file holds the design tokens (--aew-*) on :root. Add nothing after it here: staff
 * stylesheets go in ./staff.ts, a page's own stylesheet is imported by that page.
 */
import '../index.css';
import './polish.css';
import './astryx.css';
import '../../../speaking/packages/ui/src/aienglishwise-theme.css';
