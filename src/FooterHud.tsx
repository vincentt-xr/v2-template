import { Html } from "@react-three/drei";

/**
 * A full-width, camera-safe HTML footer rendered through R3F's <Html> bridge.
 * Its look is in Tailwind classes, so the editor can hide the bar or restyle it.
 */
export const FooterHud = () => (
  <Html fullscreen zIndexRange={[20, 0]} pointerEvents="none">
    <div
      data-name="Footer"
      aria-label="made with ❤️ by vincentt"
      className="pointer-events-none absolute inset-x-0 bottom-0 box-border flex min-h-12 select-none justify-center overflow-hidden border-t border-white/14 bg-[#070f1cb8] px-3 py-2.5 backdrop-blur-[10px]"
    >
      {/* Its lower margin keeps it off the bar at the bottom of a phone. */}
      <div className="footer-hud__content mb-[max(0px,calc(env(safe-area-inset-bottom)-10px))] box-border max-w-full text-center font-['Space_Grotesk',system-ui,sans-serif] text-xs leading-[1.2] font-medium tracking-[0.08em] wrap-anywhere text-[#f8fafcd1]">
        made with ❤️ by vincentt
      </div>
      <div className="footer-hud__shimmer" aria-hidden="true" />
    </div>
  </Html>
);
