import { NavLink } from "react-router-dom";
import { FEATURES } from "../lib/features";

export function DeveloperTabs() {
  if (!FEATURES.WORK_ITEMS) return null;
  return (
    <nav className="dev-tabs">
      <NavLink to="/dashboard" end>
        <span className="icon sm">schedule</span>
        Timer
      </NavLink>
      <NavLink to="/tasks">
        <span className="icon sm">checklist</span>
        Tasks
      </NavLink>
    </nav>
  );
}
