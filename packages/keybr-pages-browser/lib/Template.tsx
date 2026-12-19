import { PortalContainer, Toaster } from "@keybr/widget";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { NavMenu } from "./NavMenu.tsx";
import * as styles from "./Template.module.less";

export function Template({
  path,
  children,
}: {
  readonly path: string;
  readonly children: ReactNode;
}) {
  // Local ad-free build: always use the layout without ad banners.
  const mainRef = useRef<HTMLElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  useAutoZoom(mainRef, zoomRef);
  return (
    <div className={styles.bodyAlt}>
      <main ref={mainRef} className={styles.mainAlt}>
        <div ref={zoomRef} className={styles.zoom}>
          {children}
        </div>
        <PortalContainer />
        <Toaster />
      </main>
      <nav className={styles.navAlt}>
        <NavMenu currentPath={path} />
      </nav>
      <EnvName />
    </div>
  );
}

/**
 * Scales the page content in the middle so that it fills the available space,
 * keeping a margin around it, and follows the size of the window.
 *
 * The content is scaled with CSS `zoom` so that layout, text and mouse
 * positions stay consistent. The zoom level is limited by the width of the
 * main column and, for pages that fit on one screen, by the window height,
 * so that such pages never need scrolling.
 */
function useAutoZoom(
  mainRef: { readonly current: HTMLElement | null },
  zoomRef: { readonly current: HTMLDivElement | null },
): void {
  useLayoutEffect(() => {
    const main = mainRef.current;
    const zoomed = zoomRef.current;
    if (main == null || zoomed == null) {
      return;
    }
    const maxZoom = 3;
    let frame = 0;
    const update = (): void => {
      const current = Number(zoomed.style.zoom) || 1;
      const screen = zoomed.querySelector("section");
      if (screen == null) {
        apply(1);
        return;
      }
      const style = getComputedStyle(screen);
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const margin = 2 * rem;
      // Natural (unscaled) size of the content.
      const naturalWidth = parseFloat(style.maxInlineSize) || 70 * rem;
      const naturalHeight =
        screen.getBoundingClientRect().height / current +
        parseFloat(style.marginBlockStart) +
        parseFloat(style.marginBlockEnd);
      // Space available for it.
      const availableWidth = main.getBoundingClientRect().width - 2 * margin;
      const availableHeight = window.innerHeight;
      let zoom = availableWidth / naturalWidth;
      if (naturalHeight <= availableHeight) {
        zoom = Math.min(zoom, availableHeight / naturalHeight);
      }
      apply(Math.min(maxZoom, Math.max(1, Math.floor(zoom * 50) / 50)));
    };
    const apply = (zoom: number): void => {
      const current = Number(zoomed.style.zoom) || 1;
      if (Math.abs(zoom - current) >= 0.02) {
        zoomed.style.zoom = zoom === 1 ? "" : String(zoom);
      }
    };
    const schedule = (): void => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(main);
    resizeObserver.observe(zoomed);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [mainRef, zoomRef]);
}

function EnvName() {
  return process.env.NODE_ENV === "production" ? null : (
    <div
      style={{
        position: "fixed",
        zIndex: "1",
        insetInlineEnd: "0px",
        insetBlockEnd: "0px",
        padding: "5px",
        margin: "5px",
        border: "1px solid red",
        color: "red",
      }}
    >
      {`process.env.NODE_ENV=${process.env.NODE_ENV}`}
    </div>
  );
}
