/**
 * Render groups: parts of the scene drawn one group after another, in the order they are written.
 * A later group draws over an earlier one, however near its parts are.
 */
import { SequentialRenderPasses } from "@vincentt-xr/sdk";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Camera, Group, Object3D, Raycaster } from "three";

export type RenderGroupProps = {
  name?: string;
  /** Whether the group is drawn. */
  visible?: boolean;
  children?: ReactNode;
};

/** The SDK keeps camera layers 29 to 31 for itself, the last one for the camera picture. */
const MOST = 28;
const CAMERA_PICTURE = 31;

type Order = {
  groups: Set<Object3D>;
  /** Whoever draws them all: the first group there. */
  leads: (() => void) | null;
  /** The layer each part was put on. */
  put: Map<Object3D, number>;
  /** What is drawn, first to last. The same array for as long as the scene lives. */
  passes: number[];
};

const orders = new WeakMap<Object3D, Order>();

/** How each group takes over the drawing when the one before it goes. */
const waiting = new WeakMap<Object3D, () => void>();

const orderOf = (scene: Object3D): Order => {
  let order = orders.get(scene);
  if (!order) {
    order = { groups: new Set(), leads: null, put: new Map(), passes: [] };
    orders.set(scene, order);
  }
  return order;
};

type Kinds = {
  isMesh?: boolean;
  isLine?: boolean;
  isPoints?: boolean;
  isSprite?: boolean;
  isLight?: boolean;
};

const isDrawn = (o: Object3D & Kinds) =>
  !!(o.isMesh || o.isLine || o.isPoints || o.isSprite);

/** The SDK's reshape works on the whole picture so far, and draws in the last pass wherever it is. */
const isWholePicture = (o: Object3D) => o.name === "FaceLiquify";

/**
 * Gives every part the layer of its place in the order. It runs before each picture, so a part that
 * loads late joins its own group. What the app put on a layer itself stays there.
 */
const arrange = (
  scene: Object3D,
  order: Order,
  camera: Camera,
  raycaster: Raycaster,
) => {
  const seen = new Set<Object3D>();
  let pass = 0;
  /** The group of the latest part, and whether any part has come yet. */
  let latest: Object3D | null = null;
  let any = false;
  let picture = false;

  const place = (o: Object3D, layer: number) => {
    const was = order.put.get(o) ?? 0;
    // Back on the first layer: the app set it again.
    if (o.layers.isEnabled(0) || was !== layer) {
      o.layers.disable(0);
      o.layers.disable(was);
      o.layers.enable(layer);
    }
    order.put.set(o, layer);
    seen.add(o);
  };
  const visit = (o: Object3D, group: Object3D | null) => {
    if (!o.visible) return;
    const own = order.groups.has(o) ? o : group;
    picture ||= o.layers.isEnabled(CAMERA_PICTURE);
    const ours = o.layers.isEnabled(0) || order.put.has(o);
    if (ours && isDrawn(o) && !isWholePicture(o)) {
      if (!any || own !== latest) pass = Math.min(pass + 1, MOST);
      any = true;
      latest = own;
      place(o, pass);
    } else if (
      ours &&
      own &&
      (o as Kinds).isLight &&
      o.userData.lights === "group"
    ) {
      // The pass its group has, or will have with its first part.
      place(o, own === latest ? pass : Math.min(pass + 1, MOST));
    }
    o.children.forEach((child) => visit(child, own));
  };
  visit(scene, null);

  order.put.forEach((layer, o) => {
    if (seen.has(o)) return;
    // Hidden, taken out, or a light that shines on everything again.
    o.layers.disable(layer);
    o.layers.enable(0);
    order.put.delete(o);
  });
  const { passes } = order;
  passes.length = 0;
  if (picture) passes.push(CAMERA_PICTURE);
  for (let i = 1; i <= pass; i += 1) passes.push(i);
  passes.forEach((layer) => {
    camera.layers.enable(layer);
    raycaster.layers.enable(layer);
  });
};

const release = (order: Order) => {
  order.put.forEach((layer, o) => {
    o.layers.disable(layer);
    o.layers.enable(0);
  });
  order.put.clear();
};

/** Draws every group of the scene; there is one, whatever the number of groups. */
const Draw = () => {
  const { scene, camera, raycaster } = useThree();
  const order = orderOf(scene);
  const run = useCallback(
    () => arrange(scene, order, camera, raycaster),
    [scene, order, camera, raycaster],
  );
  useLayoutEffect(run, [run]);
  // After everything that moves or shows a part, and just before the picture.
  useFrame(run, 0.5);
  return <SequentialRenderPasses layers={order.passes} />;
};

export const RenderGroup = ({
  name,
  visible = true,
  children,
}: RenderGroupProps) => {
  const ref = useRef<Group>(null);
  const scene = useThree((s) => s.scene);
  const [leads, setLeads] = useState(false);

  useLayoutEffect(() => {
    const own = ref.current;
    if (!own) return undefined;
    const order = orderOf(scene);
    order.groups.add(own);
    const lead = () => {
      order.leads = lead;
      setLeads(true);
    };
    waiting.set(own, lead);
    if (!order.leads) lead();
    return () => {
      order.groups.delete(own);
      if (order.leads !== lead) return;
      order.leads = null;
      setLeads(false);
      const next = order.groups.values().next().value;
      if (next) waiting.get(next)?.();
      else release(order);
    };
  }, [scene]);

  return (
    <group ref={ref} name={name} visible={visible}>
      {children}
      {leads ? <Draw /> : null}
    </group>
  );
};
