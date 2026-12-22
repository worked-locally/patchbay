/** How much the chrome is enlarged on very large screens (--ui in styles.css). Canvas zoom is separate. */
export const uiScale = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1;
