import { Link, type LayoutComponent } from "liveviewjs";

export const RootLayout: LayoutComponent = ({ children }) => (
  <div class="app-shell">
    <header>
      <nav>
        <Link navigate="/">Home</Link>
        {" · "}
        <Link navigate="/about">About</Link>
      </nav>
    </header>
    <main>{children}</main>
  </div>
);

export default RootLayout;
