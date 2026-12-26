import { JS } from "./jsCommands";

describe("Phoenix LiveView 1.2.18 JS commands", () => {
  it("serializes addClass / add_class, removeClass / remove_class, and toggleClass / toggle_class omitting null/undefined options", () => {
    expect(JS.addClass("red underline").toString()).toBe('[["add_class",{"names":["red","underline"]}]]');
    expect(new JS().add_class("red underline", { to: "#box" }).toString()).toBe(
      '[["add_class",{"names":["red","underline"],"to":"#box"}]]'
    );
    expect(
      JS.addClass("red", { to: "#box", time: 300, transition: "fade-in-scale", blocking: false }).toString()
    ).toBe('[["add_class",{"blocking":false,"names":["red"],"time":300,"to":"#box","transition":[["fade-in-scale"],[],[]]}]]');

    expect(JS.removeClass("red underline", { to: "#box" }).toString()).toBe(
      '[["remove_class",{"names":["red","underline"],"to":"#box"}]]'
    );
    expect(JS.remove_class("red").toString()).toBe('[["remove_class",{"names":["red"]}]]');

    expect(JS.toggleClass("active open", { to: { inner: ".menu" } }).toString()).toBe(
      '[["toggle_class",{"names":["active","open"],"to":{"inner":".menu"}}]]'
    );
    expect(JS.toggle_class("active").toString()).toBe('[["toggle_class",{"names":["active"]}]]');
  });

  it("serializes show, hide, and toggle with transitions and display", () => {
    expect(JS.show().toString()).toBe('[["show",{}]]');
    expect(JS.show({ to: "#modal", display: "flex", time: 150, transition: "fade-in" }).toString()).toBe(
      '[["show",{"display":"flex","time":150,"to":"#modal","transition":[["fade-in"],[],[]]}]]'
    );

    expect(JS.hide().toString()).toBe('[["hide",{}]]');
    expect(JS.hide({ to: "#modal", transition: ["ease-out", "opacity-100", "opacity-0"], time: 250 }).toString()).toBe(
      '[["hide",{"time":250,"to":"#modal","transition":[["ease-out"],["opacity-100"],["opacity-0"]]}]]'
    );

    expect(JS.toggle().toString()).toBe('[["toggle",{}]]');
    expect(
      JS.toggle({
        to: "#toggle_me",
        in: ["fade-in", "opacity-0", "opacity-100"],
        out: ["fade-out", "opacity-100", "opacity-0"],
        time: 300,
        display: "inline",
      }).toString()
    ).toBe(
      '[["toggle",{"display":"inline","ins":[["fade-in"],["opacity-0"],["opacity-100"]],"outs":[["fade-out"],["opacity-100"],["opacity-0"]],"time":300,"to":"#toggle_me"}]]'
    );
  });

  it("serializes setAttribute, removeAttribute, toggleAttribute, and ignoreAttributes in camelCase and snake_case", () => {
    expect(JS.setAttribute(["aria-expanded", "true"], { to: "#dropdown" }).toString()).toBe(
      '[["set_attr",{"attr":["aria-expanded","true"],"to":"#dropdown"}]]'
    );
    expect(JS.set_attribute(["disabled", ""]).toString()).toBe('[["set_attr",{"attr":["disabled",""]}]]');

    expect(JS.removeAttribute("aria-expanded", { to: "#dropdown" }).toString()).toBe(
      '[["remove_attr",{"attr":"aria-expanded","to":"#dropdown"}]]'
    );
    expect(JS.remove_attribute("disabled").toString()).toBe('[["remove_attr",{"attr":"disabled"}]]');

    expect(JS.toggleAttribute(["open", "true"], { to: "#dialog" }).toString()).toBe(
      '[["toggle_attr",{"attr":["open","true"],"to":"#dialog"}]]'
    );
    expect(JS.toggle_attribute(["aria-expanded", "true", "false"], { to: { closest: ".card" } }).toString()).toBe(
      '[["toggle_attr",{"attr":["aria-expanded","true","false"],"to":{"closest":".card"}}]]'
    );

    expect(JS.ignoreAttributes("open").toString()).toBe('[["ignore_attrs",{"attrs":["open"]}]]');
    expect(JS.ignore_attributes(["open", "data-*"], { to: "#dialog" }).toString()).toBe(
      '[["ignore_attrs",{"attrs":["open","data-*"],"to":"#dialog"}]]'
    );
  });

  it("serializes focus, focusFirst, pushFocus, popFocus, navigate, patch, exec, and transition", () => {
    expect(JS.focus({ to: "#input" }).toString()).toBe('[["focus",{"to":"#input"}]]');
    expect(JS.focusFirst({ to: "#modal" }).toString()).toBe('[["focus_first",{"to":"#modal"}]]');
    expect(JS.focus_first().toString()).toBe('[["focus_first",{}]]');
    expect(JS.pushFocus({ to: "#btn" }).toString()).toBe('[["push_focus",{"to":"#btn"}]]');
    expect(JS.push_focus().toString()).toBe('[["push_focus",{}]]');
    expect(JS.popFocus().toString()).toBe('[["pop_focus",{}]]');
    expect(JS.pop_focus().toString()).toBe('[["pop_focus",{}]]');

    expect(JS.navigate("/dashboard").toString()).toBe('[["navigate",{"href":"/dashboard","replace":false}]]');
    expect(JS.navigate("/dashboard", { replace: true }).toString()).toBe(
      '[["navigate",{"href":"/dashboard","replace":true}]]'
    );

    expect(JS.patch("/items?page=2").toString()).toBe('[["patch",{"href":"/items?page=2","replace":false}]]');
    expect(JS.patch("/items?page=2", { replace: true }).toString()).toBe(
      '[["patch",{"href":"/items?page=2","replace":true}]]'
    );

    expect(JS.exec("phx-remove", { to: "#modal" }).toString()).toBe(
      '[["exec",{"attr":"phx-remove","to":"#modal"}]]'
    );

    expect(JS.transition("shake", { to: { document: "#box" }, time: 300 }).toString()).toBe(
      '[["transition",{"time":300,"to":"#box","transition":[["shake"],[],[]]}]]'
    );
  });

  it("serializes dispatch and push, validates click detail & blocking done, and supports concat/chaining/toEncodable", () => {
    expect(JS.dispatch("click", { to: "#btn" }).toString()).toBe('[["dispatch",{"event":"click","to":"#btn"}]]');
    expect(
      JS.dispatch("custom:copy", { to: "#code", detail: { text: "hi" }, bubbles: false, blocking: true }).toString()
    ).toBe(
      '[["dispatch",{"blocking":true,"bubbles":false,"detail":{"text":"hi"},"event":"custom:copy","to":"#code"}]]'
    );
    expect(() => JS.dispatch("click", { detail: { a: 1 } })).toThrow(/click events cannot be dispatched with "detail"/);
    expect(() => JS.dispatch("custom", { blocking: true, detail: { done: true } })).toThrow(/must not contain a "done" key/);

    expect(JS.push("save", { target: 2, loading: "#spinner", pageLoading: true, value: { mode: "fast" } }).toString()).toBe(
      '[["push",{"event":"save","loading":"#spinner","page_loading":true,"target":2,"value":{"mode":"fast"}}]]'
    );

    const a = JS.show({ to: "#panel" });
    const b = JS.setAttribute(["aria-expanded", "true"], { to: "#panel" });
    const combined = JS.concat(a, b).focus({ to: "#panel-input" });
    expect(combined.toEncodable()).toEqual([
      ["show", { to: "#panel" }],
      ["set_attr", { attr: ["aria-expanded", "true"], to: "#panel" }],
      ["focus", { to: "#panel-input" }],
    ]);
    // Immutability: original commands unchanged
    expect(a.toEncodable()).toHaveLength(1);
    expect(JSON.stringify({ js: a })).toBe('{"js":[["show",{"to":"#panel"}]]}');
  });
});
