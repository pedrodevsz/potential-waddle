"use client";

import Image from "next/image";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ProjectImage } from "@/types/portfolio";

type Props = { images: ProjectImage[]; title: string };
type Gesture = {
  pointer: number;
  x: number;
  y: number;
  width: number;
  delta: number;
  horizontal: boolean;
  displaced: boolean;
};

export function ProjectGallery({ images, title }: Props) {
  const [index, setIndex] = useState(0);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<ProjectImage | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const locked = useRef(false);
  const suppressClick = useRef(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const blockClick = (event: MouseEvent) => {
      const card = root.current?.closest(".project-card") ?? root.current;
      if (
        suppressClick.current &&
        event.detail > 0 &&
        event.target instanceof Node &&
        card?.contains(event.target)
      ) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick.current = false;
      }
    };
    document.addEventListener("click", blockClick, true);
    const pending = timers.current;
    return () => {
      document.removeEventListener("click", blockClick, true);
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    const modal = dialog.current;
    const trigger = opener.current;
    if (!selected || !modal) return;
    modal.showModal();

    return () => {
      modal.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [selected]);

  function later(callback: () => void, delay: number) {
    const handle = setTimeout(() => {
      timers.current.delete(handle);
      callback();
    }, delay);
    timers.current.add(handle);
    return handle;
  }

  function unlock() {
    locked.current = false;
    setBusy(false);
  }

  function next(direction = 1) {
    if (locked.current || gesture.current) return;
    setDragging(false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIndex((current) => (current + 1) % images.length);
      setOffset(0);
      return;
    }
    locked.current = true;
    setBusy(true);
    setLeaving(true);
    setOffset(direction * (stage.current?.clientWidth ?? 300) * 0.9);
    later(() => {
      setIndex((current) => (current + 1) % images.length);
      setOffset(0);
      setLeaving(false);
      later(unlock, 220);
    }, 220);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      locked.current ||
      gesture.current
    )
      return;
    suppressClick.current = false;
    gesture.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: event.currentTarget.clientWidth,
      delta: 0,
      horizontal: false,
      displaced: false,
    };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointer) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (Math.hypot(dx, dy) >= 8) current.displaced = true;
    if (
      images.length < 2 ||
      (!current.horizontal && Math.abs(dy) >= Math.abs(dx))
    )
      return;
    if (!current.horizontal) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      current.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    event.preventDefault();
    current.delta = Math.max(
      -current.width * 0.9,
      Math.min(current.width * 0.9, dx),
    );
    setOffset(current.delta);
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || current.pointer !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    if (
      cancelled ||
      current.displaced ||
      Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 8
    ) {
      suppressClick.current = true;
      if (clickTimer.current !== null) {
        clearTimeout(clickTimer.current);
        timers.current.delete(clickTimer.current);
      }
      clickTimer.current = later(() => {
        suppressClick.current = false;
        clickTimer.current = null;
      }, 350);
    }
    if (!current.horizontal) return;
    const threshold = Math.min(80, Math.max(48, current.width * 0.2));
    if (!cancelled && Math.abs(current.delta) >= threshold) {
      next(Math.sign(current.delta));
    } else {
      setOffset(0);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        locked.current = true;
        setBusy(true);
        later(unlock, 220);
      }
    }
  }

  return (
    <section
      className="project-gallery"
      ref={root}
      aria-label={`Imagens de ${title}`}
    >
      <div
        className={images.length > 1 ? "project-gallery-viewport" : undefined}
      >
        <div
          className={`project-visual project-gallery-stage ${dragging ? "is-dragging" : ""}`}
          ref={stage}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={(event) => finish(event)}
          onPointerCancel={(event) => finish(event, true)}
          onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget) finish(event, true);
          }}
          onPointerLeave={(event) => {
            if (!gesture.current?.horizontal) finish(event, true);
          }}
        >
          {images.map((image, imageIndex) => {
            const rank = (imageIndex - index + images.length) % images.length;
            const front = rank === 0;
            return (
              <button
                type="button"
                key={image.id}
                className={`project-gallery-sheet ${front ? "is-front" : ""} ${front && leaving ? "is-leaving" : ""}`}
                aria-hidden={!front}
                disabled={!front}
                aria-disabled={front && busy}
                aria-label={`Ampliar imagem ${imageIndex + 1} de ${title}`}
                onClick={(event) => {
                  if (locked.current || gesture.current) return;
                  opener.current = event.currentTarget;
                  setSelected(image);
                }}
                style={
                  {
                    zIndex: images.length - rank,
                    "--sheet-x": `${front ? offset : (rank % 2 ? 1 : -1) * 3}px`,
                    "--sheet-y": `${front ? 0 : -rank * 3}px`,
                    "--sheet-rotation": `${front ? offset / 30 : (rank % 2 ? 1 : -1) * 1.2}deg`,
                    "--sheet-scale": 1 - rank * 0.015,
                  } as CSSProperties
                }
              >
                <Image
                  src={image.src}
                  alt={front ? image.alt : ""}
                  fill
                  unoptimized={image.src.startsWith("https://")}
                  sizes="(min-width: 1120px) 500px, (min-width: 860px) 740px, 100vw"
                  draggable={false}
                />
              </button>
            );
          })}
        </div>
      </div>
      {images.length > 1 && (
        <div className="project-gallery-controls">
          <output aria-live="polite" aria-atomic="true">
            Imagem {index + 1} de {images.length}
          </output>
          <button
            type="button"
            aria-disabled={busy}
            onClick={() => next()}
            aria-label={`Próxima imagem de ${title}`}
          >
            Próxima imagem <span aria-hidden="true">↗</span>
          </button>
        </div>
      )}
      {selected && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the close button dismiss the modal by keyboard.
        <dialog
          className="project-image-dialog"
          ref={dialog}
          aria-label={`Imagem ampliada de ${title}`}
          onCancel={(event) => {
            event.preventDefault();
            setSelected(null);
          }}
          onClick={(event) => {
            const image = event.currentTarget.querySelector("img");
            if (!image?.naturalWidth || event.target === event.currentTarget) {
              setSelected(null);
              return;
            }
            if (!(event.target instanceof HTMLDivElement)) return;
            const bounds = image.getBoundingClientRect();
            const scale = Math.min(
              bounds.width / image.naturalWidth,
              bounds.height / image.naturalHeight,
            );
            if (
              Math.abs(event.clientX - bounds.left - bounds.width / 2) >
                (image.naturalWidth * scale) / 2 ||
              Math.abs(event.clientY - bounds.top - bounds.height / 2) >
                (image.naturalHeight * scale) / 2
            )
              setSelected(null);
          }}
        >
          <div className="project-image-dialog-frame">
            <Image
              src={selected.src}
              alt={selected.alt}
              fill
              sizes="100vw"
              unoptimized={selected.src.startsWith("https://")}
            />
          </div>
          <button type="button" onClick={() => setSelected(null)}>
            Fechar
          </button>
        </dialog>
      )}
    </section>
  );
}
