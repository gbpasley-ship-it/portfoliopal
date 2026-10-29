/**
 * Dark / light mode. Dark is the default; "light" is saved in this browser
 * (perch.theme.v1) and applied as data-theme="light" on <html>, which swaps
 * the color tokens in globals.css.
 */
export const THEME_KEY = "perch.theme.v1";

/** Runs in <head> before first paint, so a light-mode visitor never sees a dark flash. */
export const THEME_INIT_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light")document.documentElement.dataset.theme="light";}catch(e){}`;
