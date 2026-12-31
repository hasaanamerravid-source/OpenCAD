import { render } from "solid-js/web";
import App from "./App";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("OpenCAD root element #root was not found.");

render(() => <App />, root);
