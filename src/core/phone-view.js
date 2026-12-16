export const mobile = Math.min(screen.width, screen.height) < 900 &&
    (matchMedia('(pointer: coarse)').matches || /iPhone|iPod/.test(navigator.userAgent));
export const portrait = () => mobile && innerWidth <= innerHeight;
export const rotatePrompt = document.getElementById('rotate-phone');
