document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('#gallery-app, #vsgt-app').forEach((root) => {
    const video = root.querySelector('.vsgt-video');
    const thumbs = Array.from(root.querySelectorAll('.vsgt-thumb'));

    const select = (thumb) => {
      thumbs.forEach((t) => {
        const on = t === thumb;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      video.poster = thumb.dataset.poster || '';
      video.src = thumb.dataset.video;
      video.load();
      const play = video.play();
      if (play) play.catch(() => {});
    };

    thumbs.forEach((thumb) => thumb.addEventListener('click', () => select(thumb)));
  });
});
