import "./lab.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Lab } from "./lab.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
