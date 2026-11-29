import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MettleComments } from "./mettle-comments";
import { DemoPage } from "./DemoPage.jsx";
import "./demo.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <DemoPage />
    <MettleComments
      supabaseUrl={import.meta.env.VITE_SUPABASE_URL}
      supabaseKey={import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}
      project="mettle-comments"
    />
  </StrictMode>,
);
