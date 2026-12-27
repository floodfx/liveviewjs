import { createLiveView, Link } from "liveviewjs";

export const aboutLiveView = createLiveView({
  mount(socket) {
    socket.pageTitle("About");
  },
  render() {
    return (
      <section id="about-page">
        <h1>About this LiveViewJS App</h1>
        <p>Server-rendered TSX templates synced over WebSockets across Node.js, Bun, and Cloudflare Workers.</p>
        <Link navigate="/">Back to Home</Link>
      </section>
    );
  },
});

export default aboutLiveView;
