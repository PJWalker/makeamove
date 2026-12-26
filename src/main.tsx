// import 'react-devtools-cdt-mcp/register';

import { createRoot } from "react-dom/client";
import "./styles/base.css";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/transitions.css";
import "./ui/sounds";
import "./ui/sparkle";
import "./ui/iconMotion";
import App from "./app/App";
import watchForUpdates from "./platform/appUpdate";

watchForUpdates();
createRoot(document.querySelector("#app")!).render(<App />);
