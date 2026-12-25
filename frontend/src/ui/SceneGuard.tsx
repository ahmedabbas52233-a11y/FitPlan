import { Component, type ReactNode } from "react";

let supported: boolean | undefined;
const hasWebGL = () => {
  supported ??= (() => {
    try {
      const context = document.createElement("canvas").getContext("webgl2");
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      return context !== null;
    } catch {
      return false;
    }
  })();
  return supported;
};

/** The 3D scenes repeat what the page says in words, so without WebGL the page simply goes on. */
export class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed || !hasWebGL() ? null : this.props.children;
  }
}
