/*
 * The fixed order of the stylesheets shared by every staff page (the /teacher/* chunk). They come
 * after ./global.ts, older sheets first so the redesign sheets win a tie:
 *
 *   staff-workspace.css > staff-overview.css > student-manager.css > staff-shell.css > staff-patterns.css
 *
 * Append new shared staff stylesheets at the end of this list. A page's own stylesheet is imported
 * by the page component itself and therefore loads after all of these.
 */
import './global';
import '../../../speaking/packages/ui/src/staff-workspace.css';
import '../../../speaking/packages/ui/src/staff-overview.css';
import '../../../speaking/packages/ui/src/student-manager.css';
import '../../../speaking/packages/ui/src/staff-shell.css';
import '../../../speaking/packages/ui/src/staff-patterns.css';
