import { afterPatch, staticClasses } from "@decky/ui";
import { definePlugin, routerHook } from "@decky/api";
import { Component, ReactNode } from "react";
import { MdViewCarousel } from "react-icons/md";
import { HomeShelf } from "./HomeShelf";
import { Panel } from "./Panel";
import { flushSettings, initSettings, watchSettings } from "./settings";
import { theme } from "./theme";
import { initSeries } from "./series";

const HOME_ROUTE = "/library/home";

/** If anything in Home Shelf throws, fall back to Steam's own Home instead of a blank page. */
class SafeHome extends Component<{ stock: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[Home Shelf] crashed, showing Steam's Home instead", error);
  }
  render() {
    return this.state.failed ? this.props.stock : this.props.children;
  }
}

const withShelf = (stock: ReactNode) => (
  <SafeHome stock={stock}>
    <HomeShelf stock={stock} />
  </SafeHome>
);

export default definePlugin(() => {
  // The OLED theme follows its setting (on by default) once settings have loaded.
  let stopWatching: (() => void) | undefined;
  let dismounted = false;
  initSeries();
  initSettings().then(() => {
    if (dismounted) return;
    stopWatching = watchSettings((s) => {
      try {
        if (s.oledTheme) theme.start();
        else theme.stop();
      } catch (e) {
        console.error("[Home Shelf] OLED theme failed", e);
      }
    });
  });

  const patch = routerHook.addPatch(HOME_ROUTE, (props: any) => {
    const child = props?.children;
    if (!child) return props;
    if (typeof child.type === "function") {
      // Decky hands us a fresh wrapper every render; wrap what Steam's Home renders.
      afterPatch(child, "type", (_args: unknown[], ret: ReactNode) => withShelf(ret));
    } else {
      props.children = withShelf(child);
    }
    return props;
  });

  return {
    name: "Home Shelf",
    titleView: <div className={staticClasses.Title}>Home Shelf</div>,
    content: <Panel />,
    icon: <MdViewCarousel />,
    onDismount() {
      dismounted = true;
      flushSettings();
      stopWatching?.();
      theme.stop();
      routerHook.removePatch(HOME_ROUTE, patch);
    },
  };
});
