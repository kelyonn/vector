import { useEffect, useRef, useState } from 'react';

import { send } from '@/lib/device';
import { Body, animate, fit } from '@/mercury/metal';
import { useStore } from '@/store';
import { useToday } from '@/useToday';
import { drawCard } from './card';

export function Post() {
  const today = useToday();
  const look = useStore((s) => s.look);
  const setLook = useStore((s) => s.setLook);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [body] = useState(() => new Body());
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = stage.current!;
    const watch = new ResizeObserver(() => setWidth(Math.min(el.clientWidth - 40, (el.clientHeight * 9) / 16)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (width <= 0) return;
    return animate((t, dt) => {
      const { g, w, h } = fit(canvas.current!, width, (width * 16) / 9);
      drawCard(g, w, h, t, dt, body, useStore.getState(), today, photo);
    });
  }, [body, width, today, photo]);

  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      setPhoto(image);
      setLook({ card: 'photo' });
    };
    image.src = url;
  };

  // Redraw at story size, whatever the screen is.
  const share = () => {
    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1920;
    const g = out.getContext('2d')!;
    g.scale(3, 3);
    drawCard(g, 360, 640, 2, 0, new Body(), useStore.getState(), today, photo);
    out.toBlob((blob) => blob && void send(`vector-${today}.png`, blob), 'image/png');
  };

  const onPhoto = look.card === 'photo' && !!photo;

  return (
    <>
      <div className="stage card-stage" ref={stage}>
        <canvas ref={canvas} className="card" style={{ width, height: (width * 16) / 9 }} role="img" aria-label="Your day as a story card" />
      </div>
      <div className="pills below">
        <button className="pill" aria-pressed={!onPhoto} onClick={() => setLook({ card: 'poster' })}>Poster</button>
        <label className="pill" aria-pressed={onPhoto}>
          {photo ? 'Change photo' : 'On my photo'}
          <input type="file" accept="image/*" aria-label="Choose a photo" onChange={choose} />
        </label>
        {photo && !onPhoto && (
          <button className="pill" onClick={() => setLook({ card: 'photo' })}>Use photo</button>
        )}
        <button className="pill" aria-pressed={look.nums} onClick={() => setLook({ nums: !look.nums })}>Numbers</button>
        <button className="pill solid" onClick={share}>Share</button>
      </div>
    </>
  );
}
