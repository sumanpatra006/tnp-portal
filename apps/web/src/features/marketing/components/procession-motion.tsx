'use client';

import { useEffect } from 'react';
import { stageAt, TRAVEL } from '../procession';

const STEPS = 4;
const STAGGER = 0.04;

/** Pins the hero and walks the batch gate by gate with the scroll. Loads GSAP and Lenis only here. */
export function ProcessionMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.getElementById('procession');
    const hero = root?.closest('section');
    if (!root || !hero) return;

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('lenis')]).then(
      ([{ gsap }, { ScrollTrigger }, { default: Lenis }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);

        const lenis = new Lenis();
        lenis.on('scroll', () => ScrollTrigger.update());
        const tick = (time: number) => lenis.raf(time * 1000);
        gsap.ticker.add(tick);
        gsap.ticker.lagSmoothing(0);

        // Front of the procession steps off first.
        const columns = [...root.querySelectorAll<SVGElement>('[data-col]')].sort(
          (a, b) => Number(b.dataset.x) - Number(a.dataset.x),
        );
        const updateStages = () => {
          for (const column of columns) {
            const walked = Number(gsap.getProperty(column, '--p'));
            const stage = String(stageAt(Number(column.dataset.x) + (walked - 1) * TRAVEL));
            if (column.dataset.stage !== stage) column.dataset.stage = stage;
          }
        };

        const ctx = gsap.context(() => {
          gsap.set(columns, { '--p': 0 });
          const walk = gsap.timeline({
            onUpdate: updateStages,
            scrollTrigger: {
              trigger: hero,
              start: 'top top',
              end: '+=120%',
              pin: true,
              scrub: 0.5,
            },
          });
          // One step per gate, eased in and out, so the batch pauses at each gate like a file walking in.
          columns.forEach((column, i) => {
            for (let step = 1; step <= STEPS; step++) {
              walk.to(
                column,
                { '--p': step / STEPS, duration: 1, ease: 'power2.inOut' },
                i * STAGGER + step - 1,
              );
            }
          });
          updateStages();
        });

        cleanup = () => {
          ctx.revert();
          gsap.ticker.remove(tick);
          lenis.destroy();
        };
      },
    );

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  return null;
}
