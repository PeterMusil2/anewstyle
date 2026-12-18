import { useEffect, useRef } from "react";
import { isAppleQuickLookDevice, panelArPlacementForDevice } from "@anew/ar/panel";
import { publicWebOrigin } from "../lib/catalogue";

export default function ModelPreview({ label }: { label: string }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = container.current;
    if (!parent) return;
    const source = new URL("/3d/products/Rockfoil_DARKGOLD_AR_vertical_unlit.glb", publicWebOrigin).href;
    const viewer = document.createElement("model-viewer");
    viewer.setAttribute("src", source);
    viewer.setAttribute("alt", label);
    viewer.setAttribute("camera-controls", "");
    viewer.setAttribute("ar", "");
    viewer.setAttribute("ar-modes", isAppleQuickLookDevice(navigator.userAgent, navigator.maxTouchPoints) ? "quick-look" : "webxr scene-viewer");
    viewer.setAttribute("ar-placement", panelArPlacementForDevice(navigator.userAgent, navigator.maxTouchPoints));
    viewer.className = "shop-model";
    let active = true;
    import("@google/model-viewer").then(() => {
      if (active && parent.isConnected) parent.append(viewer);
    }).catch(() => {
      if (active && parent.isConnected) parent.textContent = label;
    });
    return () => {
      active = false;
      viewer.remove();
    };
  }, [label]);

  return <div ref={container} className="shop-model-wrap" />;
}
