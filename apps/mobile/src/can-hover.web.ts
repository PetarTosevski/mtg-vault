/** Whether the main pointer can hover (a mouse); on a touch screen nothing may wait for a hover (rule U4). */
export const canHover = () => window.matchMedia("(hover: hover)").matches;
