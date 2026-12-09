// Talangin "on top of your own capital": the Talangin truck drives in the first time the section is seen.
// Sections this script never armed (no JS, or content swapped in later) show every truck at once.
for (const section of document.querySelectorAll<HTMLElement>('[data-trucks]')) {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
  section.classList.add('tl-armed');
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      section.classList.add('is-seen');
      seen.disconnect();
    },
    { threshold: 0.35 },
  );
  seen.observe(section);
}
