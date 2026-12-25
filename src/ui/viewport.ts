/**
 * Phones and other small screens, where windows fill the screen and only one
 * sidebar opens at a time. The CSS uses the same `(max-width: 600px)`.
 */
const isPhone = () => matchMedia("(max-width: 600px)").matches;

/** A phone either way up, where the sidebars start shut so the map shows. */
export const isSmallScreen = () => matchMedia("(max-width: 600px), (max-height: 500px)").matches;

export default isPhone;
