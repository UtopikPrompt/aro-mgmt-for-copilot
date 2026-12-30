var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i5 = decorators.length - 1, decorator; i5 >= 0; i5--)
    if (decorator = decorators[i5])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};

// node_modules/@lit/reactive-element/decorators/custom-element.js
var t = (t4) => (e5, o6) => {
  void 0 !== o6 ? o6.addInitializer(() => {
    customElements.define(t4, e5);
  }) : customElements.define(t4, e5);
};

// node_modules/@lit/reactive-element/css-tag.js
var t2 = globalThis;
var e = t2.ShadowRoot && (void 0 === t2.ShadyCSS || t2.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype;
var s = /* @__PURE__ */ Symbol();
var o = /* @__PURE__ */ new WeakMap();
var n = class {
  constructor(t4, e5, o6) {
    if (this._$cssResult$ = true, o6 !== s) throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");
    this.cssText = t4, this.t = e5;
  }
  get styleSheet() {
    let t4 = this.o;
    const s4 = this.t;
    if (e && void 0 === t4) {
      const e5 = void 0 !== s4 && 1 === s4.length;
      e5 && (t4 = o.get(s4)), void 0 === t4 && ((this.o = t4 = new CSSStyleSheet()).replaceSync(this.cssText), e5 && o.set(s4, t4));
    }
    return t4;
  }
  toString() {
    return this.cssText;
  }
};
var r = (t4) => new n("string" == typeof t4 ? t4 : t4 + "", void 0, s);
var i = (t4, ...e5) => {
  const o6 = 1 === t4.length ? t4[0] : e5.reduce((e6, s4, o7) => e6 + ((t5) => {
    if (true === t5._$cssResult$) return t5.cssText;
    if ("number" == typeof t5) return t5;
    throw Error("Value passed to 'css' function must be a 'css' function result: " + t5 + ". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.");
  })(s4) + t4[o7 + 1], t4[0]);
  return new n(o6, t4, s);
};
var S = (s4, o6) => {
  if (e) s4.adoptedStyleSheets = o6.map((t4) => t4 instanceof CSSStyleSheet ? t4 : t4.styleSheet);
  else for (const e5 of o6) {
    const o7 = document.createElement("style"), n5 = t2.litNonce;
    void 0 !== n5 && o7.setAttribute("nonce", n5), o7.textContent = e5.cssText, s4.appendChild(o7);
  }
};
var c = e ? (t4) => t4 : (t4) => t4 instanceof CSSStyleSheet ? ((t5) => {
  let e5 = "";
  for (const s4 of t5.cssRules) e5 += s4.cssText;
  return r(e5);
})(t4) : t4;

// node_modules/@lit/reactive-element/reactive-element.js
var { is: i2, defineProperty: e2, getOwnPropertyDescriptor: h, getOwnPropertyNames: r2, getOwnPropertySymbols: o2, getPrototypeOf: n2 } = Object;
var a = globalThis;
var c2 = a.trustedTypes;
var l = c2 ? c2.emptyScript : "";
var p = a.reactiveElementPolyfillSupport;
var d = (t4, s4) => t4;
var u = { toAttribute(t4, s4) {
  switch (s4) {
    case Boolean:
      t4 = t4 ? l : null;
      break;
    case Object:
    case Array:
      t4 = null == t4 ? t4 : JSON.stringify(t4);
  }
  return t4;
}, fromAttribute(t4, s4) {
  let i5 = t4;
  switch (s4) {
    case Boolean:
      i5 = null !== t4;
      break;
    case Number:
      i5 = null === t4 ? null : Number(t4);
      break;
    case Object:
    case Array:
      try {
        i5 = JSON.parse(t4);
      } catch (t5) {
        i5 = null;
      }
  }
  return i5;
} };
var f = (t4, s4) => !i2(t4, s4);
var b = { attribute: true, type: String, converter: u, reflect: false, useDefault: false, hasChanged: f };
Symbol.metadata ??= /* @__PURE__ */ Symbol("metadata"), a.litPropertyMetadata ??= /* @__PURE__ */ new WeakMap();
var y = class extends HTMLElement {
  static addInitializer(t4) {
    this._$Ei(), (this.l ??= []).push(t4);
  }
  static get observedAttributes() {
    return this.finalize(), this._$Eh && [...this._$Eh.keys()];
  }
  static createProperty(t4, s4 = b) {
    if (s4.state && (s4.attribute = false), this._$Ei(), this.prototype.hasOwnProperty(t4) && ((s4 = Object.create(s4)).wrapped = true), this.elementProperties.set(t4, s4), !s4.noAccessor) {
      const i5 = /* @__PURE__ */ Symbol(), h3 = this.getPropertyDescriptor(t4, i5, s4);
      void 0 !== h3 && e2(this.prototype, t4, h3);
    }
  }
  static getPropertyDescriptor(t4, s4, i5) {
    const { get: e5, set: r6 } = h(this.prototype, t4) ?? { get() {
      return this[s4];
    }, set(t5) {
      this[s4] = t5;
    } };
    return { get: e5, set(s5) {
      const h3 = e5?.call(this);
      r6?.call(this, s5), this.requestUpdate(t4, h3, i5);
    }, configurable: true, enumerable: true };
  }
  static getPropertyOptions(t4) {
    return this.elementProperties.get(t4) ?? b;
  }
  static _$Ei() {
    if (this.hasOwnProperty(d("elementProperties"))) return;
    const t4 = n2(this);
    t4.finalize(), void 0 !== t4.l && (this.l = [...t4.l]), this.elementProperties = new Map(t4.elementProperties);
  }
  static finalize() {
    if (this.hasOwnProperty(d("finalized"))) return;
    if (this.finalized = true, this._$Ei(), this.hasOwnProperty(d("properties"))) {
      const t5 = this.properties, s4 = [...r2(t5), ...o2(t5)];
      for (const i5 of s4) this.createProperty(i5, t5[i5]);
    }
    const t4 = this[Symbol.metadata];
    if (null !== t4) {
      const s4 = litPropertyMetadata.get(t4);
      if (void 0 !== s4) for (const [t5, i5] of s4) this.elementProperties.set(t5, i5);
    }
    this._$Eh = /* @__PURE__ */ new Map();
    for (const [t5, s4] of this.elementProperties) {
      const i5 = this._$Eu(t5, s4);
      void 0 !== i5 && this._$Eh.set(i5, t5);
    }
    this.elementStyles = this.finalizeStyles(this.styles);
  }
  static finalizeStyles(s4) {
    const i5 = [];
    if (Array.isArray(s4)) {
      const e5 = new Set(s4.flat(1 / 0).reverse());
      for (const s5 of e5) i5.unshift(c(s5));
    } else void 0 !== s4 && i5.push(c(s4));
    return i5;
  }
  static _$Eu(t4, s4) {
    const i5 = s4.attribute;
    return false === i5 ? void 0 : "string" == typeof i5 ? i5 : "string" == typeof t4 ? t4.toLowerCase() : void 0;
  }
  constructor() {
    super(), this._$Ep = void 0, this.isUpdatePending = false, this.hasUpdated = false, this._$Em = null, this._$Ev();
  }
  _$Ev() {
    this._$ES = new Promise((t4) => this.enableUpdating = t4), this._$AL = /* @__PURE__ */ new Map(), this._$E_(), this.requestUpdate(), this.constructor.l?.forEach((t4) => t4(this));
  }
  addController(t4) {
    (this._$EO ??= /* @__PURE__ */ new Set()).add(t4), void 0 !== this.renderRoot && this.isConnected && t4.hostConnected?.();
  }
  removeController(t4) {
    this._$EO?.delete(t4);
  }
  _$E_() {
    const t4 = /* @__PURE__ */ new Map(), s4 = this.constructor.elementProperties;
    for (const i5 of s4.keys()) this.hasOwnProperty(i5) && (t4.set(i5, this[i5]), delete this[i5]);
    t4.size > 0 && (this._$Ep = t4);
  }
  createRenderRoot() {
    const t4 = this.shadowRoot ?? this.attachShadow(this.constructor.shadowRootOptions);
    return S(t4, this.constructor.elementStyles), t4;
  }
  connectedCallback() {
    this.renderRoot ??= this.createRenderRoot(), this.enableUpdating(true), this._$EO?.forEach((t4) => t4.hostConnected?.());
  }
  enableUpdating(t4) {
  }
  disconnectedCallback() {
    this._$EO?.forEach((t4) => t4.hostDisconnected?.());
  }
  attributeChangedCallback(t4, s4, i5) {
    this._$AK(t4, i5);
  }
  _$ET(t4, s4) {
    const i5 = this.constructor.elementProperties.get(t4), e5 = this.constructor._$Eu(t4, i5);
    if (void 0 !== e5 && true === i5.reflect) {
      const h3 = (void 0 !== i5.converter?.toAttribute ? i5.converter : u).toAttribute(s4, i5.type);
      this._$Em = t4, null == h3 ? this.removeAttribute(e5) : this.setAttribute(e5, h3), this._$Em = null;
    }
  }
  _$AK(t4, s4) {
    const i5 = this.constructor, e5 = i5._$Eh.get(t4);
    if (void 0 !== e5 && this._$Em !== e5) {
      const t5 = i5.getPropertyOptions(e5), h3 = "function" == typeof t5.converter ? { fromAttribute: t5.converter } : void 0 !== t5.converter?.fromAttribute ? t5.converter : u;
      this._$Em = e5;
      const r6 = h3.fromAttribute(s4, t5.type);
      this[e5] = r6 ?? this._$Ej?.get(e5) ?? r6, this._$Em = null;
    }
  }
  requestUpdate(t4, s4, i5, e5 = false, h3) {
    if (void 0 !== t4) {
      const r6 = this.constructor;
      if (false === e5 && (h3 = this[t4]), i5 ??= r6.getPropertyOptions(t4), !((i5.hasChanged ?? f)(h3, s4) || i5.useDefault && i5.reflect && h3 === this._$Ej?.get(t4) && !this.hasAttribute(r6._$Eu(t4, i5)))) return;
      this.C(t4, s4, i5);
    }
    false === this.isUpdatePending && (this._$ES = this._$EP());
  }
  C(t4, s4, { useDefault: i5, reflect: e5, wrapped: h3 }, r6) {
    i5 && !(this._$Ej ??= /* @__PURE__ */ new Map()).has(t4) && (this._$Ej.set(t4, r6 ?? s4 ?? this[t4]), true !== h3 || void 0 !== r6) || (this._$AL.has(t4) || (this.hasUpdated || i5 || (s4 = void 0), this._$AL.set(t4, s4)), true === e5 && this._$Em !== t4 && (this._$Eq ??= /* @__PURE__ */ new Set()).add(t4));
  }
  async _$EP() {
    this.isUpdatePending = true;
    try {
      await this._$ES;
    } catch (t5) {
      Promise.reject(t5);
    }
    const t4 = this.scheduleUpdate();
    return null != t4 && await t4, !this.isUpdatePending;
  }
  scheduleUpdate() {
    return this.performUpdate();
  }
  performUpdate() {
    if (!this.isUpdatePending) return;
    if (!this.hasUpdated) {
      if (this.renderRoot ??= this.createRenderRoot(), this._$Ep) {
        for (const [t6, s5] of this._$Ep) this[t6] = s5;
        this._$Ep = void 0;
      }
      const t5 = this.constructor.elementProperties;
      if (t5.size > 0) for (const [s5, i5] of t5) {
        const { wrapped: t6 } = i5, e5 = this[s5];
        true !== t6 || this._$AL.has(s5) || void 0 === e5 || this.C(s5, void 0, i5, e5);
      }
    }
    let t4 = false;
    const s4 = this._$AL;
    try {
      t4 = this.shouldUpdate(s4), t4 ? (this.willUpdate(s4), this._$EO?.forEach((t5) => t5.hostUpdate?.()), this.update(s4)) : this._$EM();
    } catch (s5) {
      throw t4 = false, this._$EM(), s5;
    }
    t4 && this._$AE(s4);
  }
  willUpdate(t4) {
  }
  _$AE(t4) {
    this._$EO?.forEach((t5) => t5.hostUpdated?.()), this.hasUpdated || (this.hasUpdated = true, this.firstUpdated(t4)), this.updated(t4);
  }
  _$EM() {
    this._$AL = /* @__PURE__ */ new Map(), this.isUpdatePending = false;
  }
  get updateComplete() {
    return this.getUpdateComplete();
  }
  getUpdateComplete() {
    return this._$ES;
  }
  shouldUpdate(t4) {
    return true;
  }
  update(t4) {
    this._$Eq &&= this._$Eq.forEach((t5) => this._$ET(t5, this[t5])), this._$EM();
  }
  updated(t4) {
  }
  firstUpdated(t4) {
  }
};
y.elementStyles = [], y.shadowRootOptions = { mode: "open" }, y[d("elementProperties")] = /* @__PURE__ */ new Map(), y[d("finalized")] = /* @__PURE__ */ new Map(), p?.({ ReactiveElement: y }), (a.reactiveElementVersions ??= []).push("2.1.2");

// node_modules/@lit/reactive-element/decorators/property.js
var o3 = { attribute: true, type: String, converter: u, reflect: false, hasChanged: f };
var r3 = (t4 = o3, e5, r6) => {
  const { kind: n5, metadata: i5 } = r6;
  let s4 = globalThis.litPropertyMetadata.get(i5);
  if (void 0 === s4 && globalThis.litPropertyMetadata.set(i5, s4 = /* @__PURE__ */ new Map()), "setter" === n5 && ((t4 = Object.create(t4)).wrapped = true), s4.set(r6.name, t4), "accessor" === n5) {
    const { name: o6 } = r6;
    return { set(r7) {
      const n6 = e5.get.call(this);
      e5.set.call(this, r7), this.requestUpdate(o6, n6, t4, true, r7);
    }, init(e6) {
      return void 0 !== e6 && this.C(o6, void 0, t4, e6), e6;
    } };
  }
  if ("setter" === n5) {
    const { name: o6 } = r6;
    return function(r7) {
      const n6 = this[o6];
      e5.call(this, r7), this.requestUpdate(o6, n6, t4, true, r7);
    };
  }
  throw Error("Unsupported decorator location: " + n5);
};
function n3(t4) {
  return (e5, o6) => "object" == typeof o6 ? r3(t4, e5, o6) : ((t5, e6, o7) => {
    const r6 = e6.hasOwnProperty(o7);
    return e6.constructor.createProperty(o7, t5), r6 ? Object.getOwnPropertyDescriptor(e6, o7) : void 0;
  })(t4, e5, o6);
}

// node_modules/@lit/reactive-element/decorators/state.js
function r4(r6) {
  return n3({ ...r6, state: true, attribute: false });
}

// node_modules/lit-html/lit-html.js
var t3 = globalThis;
var i3 = (t4) => t4;
var s2 = t3.trustedTypes;
var e4 = s2 ? s2.createPolicy("lit-html", { createHTML: (t4) => t4 }) : void 0;
var h2 = "$lit$";
var o4 = `lit$${Math.random().toFixed(9).slice(2)}$`;
var n4 = "?" + o4;
var r5 = `<${n4}>`;
var l2 = document;
var c3 = () => l2.createComment("");
var a2 = (t4) => null === t4 || "object" != typeof t4 && "function" != typeof t4;
var u2 = Array.isArray;
var d2 = (t4) => u2(t4) || "function" == typeof t4?.[Symbol.iterator];
var f2 = "[ 	\n\f\r]";
var v = /<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g;
var _ = /-->/g;
var m = />/g;
var p2 = RegExp(`>|${f2}(?:([^\\s"'>=/]+)(${f2}*=${f2}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`, "g");
var g = /'/g;
var $ = /"/g;
var y2 = /^(?:script|style|textarea|title)$/i;
var x = (t4) => (i5, ...s4) => ({ _$litType$: t4, strings: i5, values: s4 });
var b2 = x(1);
var w = x(2);
var T = x(3);
var E = /* @__PURE__ */ Symbol.for("lit-noChange");
var A = /* @__PURE__ */ Symbol.for("lit-nothing");
var C = /* @__PURE__ */ new WeakMap();
var P = l2.createTreeWalker(l2, 129);
function V(t4, i5) {
  if (!u2(t4) || !t4.hasOwnProperty("raw")) throw Error("invalid template strings array");
  return void 0 !== e4 ? e4.createHTML(i5) : i5;
}
var N = (t4, i5) => {
  const s4 = t4.length - 1, e5 = [];
  let n5, l3 = 2 === i5 ? "<svg>" : 3 === i5 ? "<math>" : "", c4 = v;
  for (let i6 = 0; i6 < s4; i6++) {
    const s5 = t4[i6];
    let a3, u3, d3 = -1, f3 = 0;
    for (; f3 < s5.length && (c4.lastIndex = f3, u3 = c4.exec(s5), null !== u3); ) f3 = c4.lastIndex, c4 === v ? "!--" === u3[1] ? c4 = _ : void 0 !== u3[1] ? c4 = m : void 0 !== u3[2] ? (y2.test(u3[2]) && (n5 = RegExp("</" + u3[2], "g")), c4 = p2) : void 0 !== u3[3] && (c4 = p2) : c4 === p2 ? ">" === u3[0] ? (c4 = n5 ?? v, d3 = -1) : void 0 === u3[1] ? d3 = -2 : (d3 = c4.lastIndex - u3[2].length, a3 = u3[1], c4 = void 0 === u3[3] ? p2 : '"' === u3[3] ? $ : g) : c4 === $ || c4 === g ? c4 = p2 : c4 === _ || c4 === m ? c4 = v : (c4 = p2, n5 = void 0);
    const x2 = c4 === p2 && t4[i6 + 1].startsWith("/>") ? " " : "";
    l3 += c4 === v ? s5 + r5 : d3 >= 0 ? (e5.push(a3), s5.slice(0, d3) + h2 + s5.slice(d3) + o4 + x2) : s5 + o4 + (-2 === d3 ? i6 : x2);
  }
  return [V(t4, l3 + (t4[s4] || "<?>") + (2 === i5 ? "</svg>" : 3 === i5 ? "</math>" : "")), e5];
};
var S2 = class _S {
  constructor({ strings: t4, _$litType$: i5 }, e5) {
    let r6;
    this.parts = [];
    let l3 = 0, a3 = 0;
    const u3 = t4.length - 1, d3 = this.parts, [f3, v2] = N(t4, i5);
    if (this.el = _S.createElement(f3, e5), P.currentNode = this.el.content, 2 === i5 || 3 === i5) {
      const t5 = this.el.content.firstChild;
      t5.replaceWith(...t5.childNodes);
    }
    for (; null !== (r6 = P.nextNode()) && d3.length < u3; ) {
      if (1 === r6.nodeType) {
        if (r6.hasAttributes()) for (const t5 of r6.getAttributeNames()) if (t5.endsWith(h2)) {
          const i6 = v2[a3++], s4 = r6.getAttribute(t5).split(o4), e6 = /([.?@])?(.*)/.exec(i6);
          d3.push({ type: 1, index: l3, name: e6[2], strings: s4, ctor: "." === e6[1] ? I : "?" === e6[1] ? L : "@" === e6[1] ? z : H }), r6.removeAttribute(t5);
        } else t5.startsWith(o4) && (d3.push({ type: 6, index: l3 }), r6.removeAttribute(t5));
        if (y2.test(r6.tagName)) {
          const t5 = r6.textContent.split(o4), i6 = t5.length - 1;
          if (i6 > 0) {
            r6.textContent = s2 ? s2.emptyScript : "";
            for (let s4 = 0; s4 < i6; s4++) r6.append(t5[s4], c3()), P.nextNode(), d3.push({ type: 2, index: ++l3 });
            r6.append(t5[i6], c3());
          }
        }
      } else if (8 === r6.nodeType) if (r6.data === n4) d3.push({ type: 2, index: l3 });
      else {
        let t5 = -1;
        for (; -1 !== (t5 = r6.data.indexOf(o4, t5 + 1)); ) d3.push({ type: 7, index: l3 }), t5 += o4.length - 1;
      }
      l3++;
    }
  }
  static createElement(t4, i5) {
    const s4 = l2.createElement("template");
    return s4.innerHTML = t4, s4;
  }
};
function M(t4, i5, s4 = t4, e5) {
  if (i5 === E) return i5;
  let h3 = void 0 !== e5 ? s4._$Co?.[e5] : s4._$Cl;
  const o6 = a2(i5) ? void 0 : i5._$litDirective$;
  return h3?.constructor !== o6 && (h3?._$AO?.(false), void 0 === o6 ? h3 = void 0 : (h3 = new o6(t4), h3._$AT(t4, s4, e5)), void 0 !== e5 ? (s4._$Co ??= [])[e5] = h3 : s4._$Cl = h3), void 0 !== h3 && (i5 = M(t4, h3._$AS(t4, i5.values), h3, e5)), i5;
}
var R = class {
  constructor(t4, i5) {
    this._$AV = [], this._$AN = void 0, this._$AD = t4, this._$AM = i5;
  }
  get parentNode() {
    return this._$AM.parentNode;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  u(t4) {
    const { el: { content: i5 }, parts: s4 } = this._$AD, e5 = (t4?.creationScope ?? l2).importNode(i5, true);
    P.currentNode = e5;
    let h3 = P.nextNode(), o6 = 0, n5 = 0, r6 = s4[0];
    for (; void 0 !== r6; ) {
      if (o6 === r6.index) {
        let i6;
        2 === r6.type ? i6 = new k(h3, h3.nextSibling, this, t4) : 1 === r6.type ? i6 = new r6.ctor(h3, r6.name, r6.strings, this, t4) : 6 === r6.type && (i6 = new Z(h3, this, t4)), this._$AV.push(i6), r6 = s4[++n5];
      }
      o6 !== r6?.index && (h3 = P.nextNode(), o6++);
    }
    return P.currentNode = l2, e5;
  }
  p(t4) {
    let i5 = 0;
    for (const s4 of this._$AV) void 0 !== s4 && (void 0 !== s4.strings ? (s4._$AI(t4, s4, i5), i5 += s4.strings.length - 2) : s4._$AI(t4[i5])), i5++;
  }
};
var k = class _k {
  get _$AU() {
    return this._$AM?._$AU ?? this._$Cv;
  }
  constructor(t4, i5, s4, e5) {
    this.type = 2, this._$AH = A, this._$AN = void 0, this._$AA = t4, this._$AB = i5, this._$AM = s4, this.options = e5, this._$Cv = e5?.isConnected ?? true;
  }
  get parentNode() {
    let t4 = this._$AA.parentNode;
    const i5 = this._$AM;
    return void 0 !== i5 && 11 === t4?.nodeType && (t4 = i5.parentNode), t4;
  }
  get startNode() {
    return this._$AA;
  }
  get endNode() {
    return this._$AB;
  }
  _$AI(t4, i5 = this) {
    t4 = M(this, t4, i5), a2(t4) ? t4 === A || null == t4 || "" === t4 ? (this._$AH !== A && this._$AR(), this._$AH = A) : t4 !== this._$AH && t4 !== E && this._(t4) : void 0 !== t4._$litType$ ? this.$(t4) : void 0 !== t4.nodeType ? this.T(t4) : d2(t4) ? this.k(t4) : this._(t4);
  }
  O(t4) {
    return this._$AA.parentNode.insertBefore(t4, this._$AB);
  }
  T(t4) {
    this._$AH !== t4 && (this._$AR(), this._$AH = this.O(t4));
  }
  _(t4) {
    this._$AH !== A && a2(this._$AH) ? this._$AA.nextSibling.data = t4 : this.T(l2.createTextNode(t4)), this._$AH = t4;
  }
  $(t4) {
    const { values: i5, _$litType$: s4 } = t4, e5 = "number" == typeof s4 ? this._$AC(t4) : (void 0 === s4.el && (s4.el = S2.createElement(V(s4.h, s4.h[0]), this.options)), s4);
    if (this._$AH?._$AD === e5) this._$AH.p(i5);
    else {
      const t5 = new R(e5, this), s5 = t5.u(this.options);
      t5.p(i5), this.T(s5), this._$AH = t5;
    }
  }
  _$AC(t4) {
    let i5 = C.get(t4.strings);
    return void 0 === i5 && C.set(t4.strings, i5 = new S2(t4)), i5;
  }
  k(t4) {
    u2(this._$AH) || (this._$AH = [], this._$AR());
    const i5 = this._$AH;
    let s4, e5 = 0;
    for (const h3 of t4) e5 === i5.length ? i5.push(s4 = new _k(this.O(c3()), this.O(c3()), this, this.options)) : s4 = i5[e5], s4._$AI(h3), e5++;
    e5 < i5.length && (this._$AR(s4 && s4._$AB.nextSibling, e5), i5.length = e5);
  }
  _$AR(t4 = this._$AA.nextSibling, s4) {
    for (this._$AP?.(false, true, s4); t4 !== this._$AB; ) {
      const s5 = i3(t4).nextSibling;
      i3(t4).remove(), t4 = s5;
    }
  }
  setConnected(t4) {
    void 0 === this._$AM && (this._$Cv = t4, this._$AP?.(t4));
  }
};
var H = class {
  get tagName() {
    return this.element.tagName;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  constructor(t4, i5, s4, e5, h3) {
    this.type = 1, this._$AH = A, this._$AN = void 0, this.element = t4, this.name = i5, this._$AM = e5, this.options = h3, s4.length > 2 || "" !== s4[0] || "" !== s4[1] ? (this._$AH = Array(s4.length - 1).fill(new String()), this.strings = s4) : this._$AH = A;
  }
  _$AI(t4, i5 = this, s4, e5) {
    const h3 = this.strings;
    let o6 = false;
    if (void 0 === h3) t4 = M(this, t4, i5, 0), o6 = !a2(t4) || t4 !== this._$AH && t4 !== E, o6 && (this._$AH = t4);
    else {
      const e6 = t4;
      let n5, r6;
      for (t4 = h3[0], n5 = 0; n5 < h3.length - 1; n5++) r6 = M(this, e6[s4 + n5], i5, n5), r6 === E && (r6 = this._$AH[n5]), o6 ||= !a2(r6) || r6 !== this._$AH[n5], r6 === A ? t4 = A : t4 !== A && (t4 += (r6 ?? "") + h3[n5 + 1]), this._$AH[n5] = r6;
    }
    o6 && !e5 && this.j(t4);
  }
  j(t4) {
    t4 === A ? this.element.removeAttribute(this.name) : this.element.setAttribute(this.name, t4 ?? "");
  }
};
var I = class extends H {
  constructor() {
    super(...arguments), this.type = 3;
  }
  j(t4) {
    this.element[this.name] = t4 === A ? void 0 : t4;
  }
};
var L = class extends H {
  constructor() {
    super(...arguments), this.type = 4;
  }
  j(t4) {
    this.element.toggleAttribute(this.name, !!t4 && t4 !== A);
  }
};
var z = class extends H {
  constructor(t4, i5, s4, e5, h3) {
    super(t4, i5, s4, e5, h3), this.type = 5;
  }
  _$AI(t4, i5 = this) {
    if ((t4 = M(this, t4, i5, 0) ?? A) === E) return;
    const s4 = this._$AH, e5 = t4 === A && s4 !== A || t4.capture !== s4.capture || t4.once !== s4.once || t4.passive !== s4.passive, h3 = t4 !== A && (s4 === A || e5);
    e5 && this.element.removeEventListener(this.name, this, s4), h3 && this.element.addEventListener(this.name, this, t4), this._$AH = t4;
  }
  handleEvent(t4) {
    "function" == typeof this._$AH ? this._$AH.call(this.options?.host ?? this.element, t4) : this._$AH.handleEvent(t4);
  }
};
var Z = class {
  constructor(t4, i5, s4) {
    this.element = t4, this.type = 6, this._$AN = void 0, this._$AM = i5, this.options = s4;
  }
  get _$AU() {
    return this._$AM._$AU;
  }
  _$AI(t4) {
    M(this, t4);
  }
};
var B = t3.litHtmlPolyfillSupport;
B?.(S2, k), (t3.litHtmlVersions ??= []).push("3.3.3");
var D = (t4, i5, s4) => {
  const e5 = s4?.renderBefore ?? i5;
  let h3 = e5._$litPart$;
  if (void 0 === h3) {
    const t5 = s4?.renderBefore ?? null;
    e5._$litPart$ = h3 = new k(i5.insertBefore(c3(), t5), t5, void 0, s4 ?? {});
  }
  return h3._$AI(t4), h3;
};

// node_modules/lit-element/lit-element.js
var s3 = globalThis;
var i4 = class extends y {
  constructor() {
    super(...arguments), this.renderOptions = { host: this }, this._$Do = void 0;
  }
  createRenderRoot() {
    const t4 = super.createRenderRoot();
    return this.renderOptions.renderBefore ??= t4.firstChild, t4;
  }
  update(t4) {
    const r6 = this.render();
    this.hasUpdated || (this.renderOptions.isConnected = this.isConnected), super.update(t4), this._$Do = D(r6, this.renderRoot, this.renderOptions);
  }
  connectedCallback() {
    super.connectedCallback(), this._$Do?.setConnected(true);
  }
  disconnectedCallback() {
    super.disconnectedCallback(), this._$Do?.setConnected(false);
  }
  render() {
    return E;
  }
};
i4._$litElement$ = true, i4["finalized"] = true, s3.litElementHydrateSupport?.({ LitElement: i4 });
var o5 = s3.litElementPolyfillSupport;
o5?.({ LitElement: i4 });
(s3.litElementVersions ??= []).push("4.2.2");

// src/webviews/components/aro-action-button.ts
var AroActionButton = class extends i4 {
  constructor() {
    super(...arguments);
    this.variant = "primary";
    this.disabled = false;
  }
  render() {
    return b2`
      <button class=${this.variant} type="button" ?disabled=${this.disabled}>
        <slot></slot>
      </button>
    `;
  }
};
AroActionButton.styles = i`
    :host {
      display: inline-block;
      min-width: 0;
      max-width: 100%;
      vertical-align: middle;
    }
    button {
      max-width: 100%;
      min-height: 30px;
      border: 1px solid var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-background)));
      border-radius: var(--aro-radius-control, 4px);
      padding: 6px 12px;
      cursor: pointer;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      font: inherit;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    button.secondary {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
      border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
    }
    button:hover:not(:disabled) {
      background: var(--vscode-button-hoverBackground);
    }
    button.secondary:hover:not(:disabled) {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    button:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }
    button:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
  `;
__decorateClass([
  n3({ type: String })
], AroActionButton.prototype, "variant", 2);
__decorateClass([
  n3({ type: Boolean })
], AroActionButton.prototype, "disabled", 2);
AroActionButton = __decorateClass([
  t("aro-action-button")
], AroActionButton);

// src/webviews/components/aro-badge.ts
var AroBadge = class extends i4 {
  render() {
    return b2`<slot></slot>`;
  }
};
AroBadge.styles = i`
    :host {
      display: inline-block;
      max-width: 100%;
      padding: 2px 7px;
      border: 1px solid transparent;
      border-radius: 10px;
      color: var(--vscode-badge-foreground);
      background: var(--vscode-badge-background);
      font-size: 11px;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
  `;
AroBadge = __decorateClass([
  t("aro-badge")
], AroBadge);

// src/webviews/components/aro-card.ts
var AroCard = class extends i4 {
  render() {
    return b2`<article><slot></slot></article>`;
  }
};
AroCard.styles = i`
    :host {
      display: block;
      min-width: 0;
      margin-bottom: var(--aro-space-2, 12px);
      border: 1px solid var(--vscode-panel-border);
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editorWidget-background);
    }
    article { min-width: 0; padding: var(--aro-space-2, 12px) var(--aro-space-3, 18px); }
  `;
AroCard = __decorateClass([
  t("aro-card")
], AroCard);

// src/webviews/components/aro-data-table.ts
var AroDataTable = class extends i4 {
  render() {
    return b2`<slot></slot>`;
  }
};
AroDataTable.styles = i`
    :host { display: block; max-width: 100%; overflow-x: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    ::slotted(table) { width: 100%; border-collapse: collapse; }
  `;
AroDataTable = __decorateClass([
  t("aro-data-table")
], AroDataTable);

// src/webviews/components/aro-dialog.ts
var AroDialog = class extends i4 {
  constructor() {
    super(...arguments);
    this.label = "Dialog";
  }
  render() {
    return b2`<section role="dialog" aria-modal="true" aria-label=${this.label}><slot></slot></section>`;
  }
};
AroDialog.styles = i`
    :host {
      position: fixed;
      z-index: 20;
      inset: 0;
      display: grid;
      place-items: center;
      box-sizing: border-box;
      padding: 20px;
      background: color-mix(in srgb, var(--vscode-editor-background) 55%, transparent);
    }
    section {
      box-sizing: border-box;
      width: min(var(--aro-dialog-width, 560px), 100%);
      max-width: 100%;
      max-height: calc(100vh - 40px);
      max-height: calc(100dvh - 40px);
      overflow: auto;
      border: 1px solid var(--vscode-widget-border);
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
      box-shadow: 0 12px 32px color-mix(in srgb, var(--vscode-widget-shadow) 25%, transparent);
    }
    @media (max-width: 440px) {
      :host { padding: 10px; }
      section { max-height: calc(100dvh - 20px); }
    }
  `;
__decorateClass([
  n3({ type: String })
], AroDialog.prototype, "label", 2);
AroDialog = __decorateClass([
  t("aro-dialog")
], AroDialog);

// src/webviews/components/aro-empty-state.ts
var AroEmptyState = class extends i4 {
  constructor() {
    super(...arguments);
    this.heading = "";
  }
  render() {
    return b2`${this.heading ? b2`<strong>${this.heading}</strong>` : b2``}<slot></slot>`;
  }
};
AroEmptyState.styles = i`
    :host {
      display: block;
      padding: var(--aro-space-4, 24px);
      border: 1px dashed var(--vscode-widget-border);
      border-radius: var(--aro-radius-panel, 6px);
      color: var(--vscode-descriptionForeground);
      text-align: center;
    }
    strong { display: block; }
  `;
__decorateClass([
  n3({ type: String })
], AroEmptyState.prototype, "heading", 2);
AroEmptyState = __decorateClass([
  t("aro-empty-state")
], AroEmptyState);

// src/webviews/components/aro-page.ts
var AroPage = class extends i4 {
  render() {
    return b2`<main><slot></slot></main>`;
  }
};
AroPage.styles = i`
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
      min-height: 100vh;
    }
    main {
      width: min(var(--aro-content-width, 1120px), 100%);
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      margin: 0 auto;
      padding: var(--aro-space-4, 24px);
    }
    @media (max-width: 760px) {
      main { padding: var(--aro-space-3, 18px) var(--aro-space-2, 12px); }
    }
    @media (max-width: 440px) {
      main { padding: 14px 10px; }
    }
  `;
AroPage = __decorateClass([
  t("aro-page")
], AroPage);

// src/webviews/components/aro-page-header.ts
var AroPageHeader = class extends i4 {
  constructor() {
    super(...arguments);
    this.heading = "";
  }
  render() {
    return b2`
      <header>
        <h1>${this.heading}</h1>
        <slot name="actions"></slot>
      </header>
    `;
  }
};
AroPageHeader.styles = i`
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--aro-space-2, 12px);
      margin-bottom: var(--aro-space-3, 18px);
    }
    h1 {
      margin: 0;
      font-size: 21px;
      line-height: 1.25;
    }
    @media (max-width: 760px) {
      header { flex-wrap: wrap; }
    }
  `;
__decorateClass([
  n3({ type: String })
], AroPageHeader.prototype, "heading", 2);
AroPageHeader = __decorateClass([
  t("aro-page-header")
], AroPageHeader);

// src/webviews/components/aro-section-header.ts
var AroSectionHeader = class extends i4 {
  constructor() {
    super(...arguments);
    this.heading = "";
  }
  render() {
    return b2`<header><h2>${this.heading}</h2><slot></slot></header>`;
  }
};
AroSectionHeader.styles = i`
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--aro-space-2, 12px);
      margin: var(--aro-space-3, 18px) 0 var(--aro-space-1, 6px);
    }
    h2 { margin: 0; font-size: 15px; }
  `;
__decorateClass([
  n3({ type: String })
], AroSectionHeader.prototype, "heading", 2);
AroSectionHeader = __decorateClass([
  t("aro-section-header")
], AroSectionHeader);

// src/webviews/components/aro-status-notice.ts
var AroStatusNotice = class extends i4 {
  constructor() {
    super(...arguments);
    this.tone = "info";
  }
  render() {
    return b2`<div class="notice ${this.tone}" role="status" aria-live="polite"><slot></slot></div>`;
  }
};
AroStatusNotice.styles = i`
    .notice {
      display: block;
      min-width: 0;
      max-width: 100%;
      padding: var(--aro-space-2, 12px) var(--aro-space-3, 18px);
      border: 1px solid var(--vscode-panel-border);
      border-left: 3px solid var(--vscode-focusBorder);
      border-radius: var(--aro-radius-control, 4px);
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-editorWidget-background);
      overflow-wrap: anywhere;
      word-break: normal;
    }
    .attention { border-left-color: var(--vscode-editorWarning-foreground); }
    .error { border-left-color: var(--vscode-errorForeground); }
    .ready { border-left-color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
    .notice:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
  `;
__decorateClass([
  n3({ type: String })
], AroStatusNotice.prototype, "tone", 2);
AroStatusNotice = __decorateClass([
  t("aro-status-notice")
], AroStatusNotice);

// src/webviews/components/aro-toolbar.ts
var AroToolbar = class extends i4 {
  render() {
    return b2`<slot></slot>`;
  }
};
AroToolbar.styles = i`
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--aro-space-1, 6px);
      margin: var(--aro-space-2, 12px) 0;
    }
  `;
AroToolbar = __decorateClass([
  t("aro-toolbar")
], AroToolbar);

// src/webviews/pages/shared.ts
document.documentElement.dataset.aroBundleLoaded = "true";
var pageStyles = i`
  :host {
    display: block;
    min-width: 0;
    max-width: 100%;
    min-height: 100vh;
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    font: 13px/1.5 var(--vscode-font-family);
    overflow-wrap: anywhere;
  }

  * { box-sizing: border-box; }

  .aro-topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 48px;
    padding: 8px 20px;
    border-bottom: 1px solid var(--vscode-panel-border);
    color: var(--vscode-descriptionForeground);
  }

  .aro-topbar strong {
    color: var(--vscode-foreground);
    font-weight: 500;
  }

  .aro-topbar > * {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 18px;
    margin-bottom: 18px;
  }

  .page-header > * {
    min-width: 0;
  }

  .page-header h1 {
    margin: 0;
    font-size: 21px;
    line-height: 1.25;
    font-weight: 600;
  }

  .page-header p {
    max-width: 760px;
    margin: 5px 0 0;
    color: var(--vscode-descriptionForeground);
  }

  h2 {
    margin: 0 0 10px;
    font-size: 15px;
    line-height: 1.35;
  }

  h3 {
    margin: 16px 0 8px;
    font-size: 13px;
  }

  p {
    margin: 5px 0 10px;
  }

  ul,
  ol {
    margin: 8px 0;
    padding-left: 22px;
  }

  li + li { margin-top: 5px; }

  code,
  pre {
    font-family: var(--vscode-editor-font-family);
    overflow-wrap: anywhere;
  }

  pre {
    padding: 10px;
    overflow: auto;
    border-radius: 4px;
    background: var(--vscode-textCodeBlock-background);
  }

  aro-card + aro-card,
  aro-card + aro-status-notice,
  aro-status-notice + aro-card {
    margin-top: 12px;
  }

  aro-status-notice,
  aro-empty-state {
    display: block;
    margin-bottom: 12px;
  }

  aro-data-table {
    margin-top: 8px;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 4px;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }

  th,
  td {
    padding: 9px 10px;
    border-bottom: 1px solid var(--vscode-panel-border);
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }

  th {
    color: var(--vscode-descriptionForeground);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  tr:last-child td,
  tr:last-child th { border-bottom: 0; }

  tbody tr:hover { background: var(--vscode-list-hoverBackground); }

  button,
  input,
  select,
  textarea {
    font: inherit;
  }

  button:not(.agent-name),
  select,
  input,
  textarea {
    border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
    border-radius: var(--aro-radius-control, 4px);
  }

  button:not(.agent-name) {
    min-height: 30px;
    padding: 6px 12px;
    cursor: pointer;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
  }

  button:not(.agent-name):hover:not(:disabled) {
    background: var(--vscode-button-hoverBackground);
  }

  button:not(.agent-name):disabled {
    cursor: not-allowed;
    opacity: .55;
  }

  input,
  select,
  textarea {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
  }

  input[type="checkbox"],
  input[type="radio"] {
    width: auto;
    accent-color: var(--vscode-focusBorder);
  }

  textarea {
    min-height: 82px;
    resize: vertical;
    line-height: 1.45;
  }

  label {
    display: grid;
    gap: 5px;
    margin: 10px 0;
  }

  details > summary { cursor: pointer; }

  :where(button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }

  .aro-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
  }

  .aro-actions > label {
    min-width: 190px;
    margin: 0;
  }

  .aro-summary-grid,
  .aro-metric-grid,
  .aro-health-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin: 12px 0 0;
  }

  .aro-summary-card,
  .aro-metric,
  .aro-health-item {
    min-width: 0;
    padding: 12px 14px;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 6px;
    background: var(--vscode-editor-background);
  }

  .aro-summary-card span,
  .aro-metric span,
  .aro-health-item span {
    display: block;
    color: var(--vscode-descriptionForeground);
    font-size: 11px;
  }

  .aro-summary-card strong,
  .aro-metric strong,
  .aro-health-item strong {
    display: block;
    margin-top: 4px;
    font-size: 21px;
    line-height: 1.2;
  }

  .aro-summary-card.approved { border-top: 3px solid var(--vscode-charts-green); }
  .aro-summary-card.revision { border-top: 3px solid var(--vscode-charts-orange); }
  .aro-summary-card.rejected { border-top: 3px solid var(--vscode-charts-red); }
  .aro-summary-card.input { border-top: 3px solid var(--vscode-charts-blue); }

  .muted,
  .subtle,
  small {
    color: var(--vscode-descriptionForeground);
  }

  .empty,
  .muted-row {
    color: var(--vscode-descriptionForeground);
  }

  .aro-section {
    margin-top: 20px;
  }

  .aro-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .aro-tabs {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    gap: 4px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--vscode-widget-border);
  }

  .aro-tab {
    max-width: 100%;
    border: 0 !important;
    border-bottom: 2px solid transparent !important;
    border-radius: 0 !important;
    color: var(--vscode-descriptionForeground) !important;
    background: transparent !important;
    overflow-wrap: anywhere;
  }

  .aro-tab[aria-selected="true"] {
    border-bottom-color: var(--vscode-focusBorder) !important;
    color: var(--vscode-foreground) !important;
    font-weight: 600;
  }

  .aro-panel-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
    gap: 10px;
  }

  .aro-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .aro-list li {
    padding: 9px 0;
    border-bottom: 1px solid var(--vscode-panel-border);
  }

  .aro-list li:last-child { border-bottom: 0; }

  .status-ready { border-left-color: var(--vscode-testing-iconPassed) !important; }
  .status-attention { border-left-color: var(--vscode-editorWarning-foreground) !important; }
  .status-error { border-left-color: var(--vscode-errorForeground) !important; }
  .status-info { border-left-color: var(--vscode-focusBorder) !important; }

  @media (max-width: 760px) {
    .aro-topbar { padding-inline: 14px; }
    .page-header { flex-wrap: wrap; }
    .aro-panel-grid { grid-template-columns: 1fr; }
    .aro-summary-grid,
    .aro-metric-grid,
    .aro-health-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 440px) {
    .aro-topbar { padding: 7px 10px; }
    .aro-actions { align-items: stretch; flex-direction: column; }
    .aro-actions > * { width: 100%; }
    .aro-summary-grid,
    .aro-metric-grid,
    .aro-health-grid { grid-template-columns: 1fr; }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      scroll-behavior: auto !important;
      transition-duration: .01ms !important;
      animation-duration: .01ms !important;
      animation-iteration-count: 1 !important;
    }
  }

  @media (forced-colors: active) {
    table,
    th,
    td,
    button,
    input,
    select,
    textarea,
    aro-card,
    aro-status-notice,
    aro-empty-state {
      border-color: CanvasText;
    }
  }
`;
var AroLitPage = class extends i4 {
  constructor() {
    super(...arguments);
    this.state = { title: "Aro", payload: null, loading: false, error: null };
    this.localPayload = null;
    this.vscode = acquireVsCodeApi();
    this.receiveHostMessage = (event) => {
      if (!isHostToWebviewMessage(event.data) || event.data.page !== this.pageId) return;
      if (event.data.type === "loading") {
        this.state = { ...this.state, loading: true, error: null };
      } else if (event.data.type === "error") {
        this.state = { ...this.state, loading: false, error: event.data.message };
      } else {
        this.localPayload = event.data.payload;
        this.state = { ...this.state, payload: event.data.payload, loading: false, error: null };
      }
    };
  }
  post(message) {
    this.vscode.postMessage(message);
  }
  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("message", this.receiveHostMessage);
    const requestState = () => this.post({ type: "refresh", page: this.pageId });
    queueMicrotask(requestState);
    window.setTimeout(requestState, 0);
  }
  disconnectedCallback() {
    window.removeEventListener("message", this.receiveHostMessage);
    super.disconnectedCallback();
  }
  renderPage(title, content, subtitle = pageDescriptions[title] ?? "") {
    return b2`
      <div class="aro-topbar">
        <span>Aro Management</span><span aria-hidden="true">/</span><strong>${title}</strong>
      </div>
      <aro-page>
        <header class="page-header">
          <div>
            <h1>${title}</h1>
            ${subtitle ? b2`<p>${subtitle}</p>` : null}
          </div>
        </header>
        ${this.state.loading ? b2`<aro-empty-state heading="Loading" state="loading"></aro-empty-state>` : this.state.error ? b2`<aro-status-notice tone="error" detail="${this.state.error}">${this.state.error}</aro-status-notice>` : content}
      </aro-page>
    `;
  }
  refresh() {
    this.post({ type: "refresh", page: this.pageId });
  }
  static {
    this.styles = pageStyles;
  }
};
__decorateClass([
  n3({ attribute: false })
], AroLitPage.prototype, "state", 2);
__decorateClass([
  r4()
], AroLitPage.prototype, "localPayload", 2);
var pageDescriptions = Object.freeze({
  "Agents": "Assign domains and manage model enablement.",
  "Aro Control Center": "Review routing health and open the controls used to manage Aro.",
  "Aro Evolution": "Turn workspace needs and missing-agent requests into reusable agents and skills.",
  "Capability Import": "Review and transfer provider capability assignments safely.",
  "Development Regression Runner": "Run development-only regression scenarios in the isolated profile.",
  "Diagnostics": "Review collected incidents, copy evidence, and prepare a redacted issue draft.",
  "Judge Metrics": "Review Judge outcomes and compare recorded model performance.",
  "Regression": "Prepare the isolated development host for regression validation.",
  "Routing Health": "See which models are available and whether Aro can route requests.",
  "Routing Insights": "Compare verified routing outcomes and model assignments across task domains.",
  "Routing Matrix": "Configure model priorities, enablement, and capability coverage by scope."
});
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isHostToWebviewMessage(value) {
  if (!isRecord(value) || typeof value.type !== "string" || typeof value.page !== "string") return false;
  if (value.type === "state") return "payload" in value;
  if (value.type === "error") return typeof value.message === "string";
  return value.type === "loading";
}

// src/webviews/pages/routing-matrix.ts
var AroRoutingMatrixPage = class extends AroLitPage {
  constructor() {
    super(...arguments);
    this.pageId = "routingMatrix";
    this.filterText = "";
    this.capabilityProvider = "";
    this.capabilityDomain = "";
  }
  render() {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const section = payload.section === "capabilities" ? "capabilities" : "matrix";
    return this.renderPage(
      section === "capabilities" ? "Model Capabilities" : "Routing Matrix",
      b2`
        <div class="toolbar">
          <div class="button-group" aria-label="Model settings section">
            <button aria-pressed=${section === "matrix"} @click=${() => this.post({ type: "selectSection", section: "matrix" })}>Routing Matrix</button>
            <button aria-pressed=${section === "capabilities"} @click=${() => this.post({ type: "selectSection", section: "capabilities" })}>Capabilities</button>
          </div>
          ${section === "matrix" ? this.renderScope(payload) : b2`<span class="saved-state">Assignments save immediately</span>`}
        </div>
        ${section === "capabilities" ? this.renderCapabilities(payload) : this.renderMatrix(payload)}
      `
    );
  }
  renderScope(payload) {
    const targetType = payload.targetType === "workspace" ? "workspace" : "global";
    const override = typeof payload.routingEnabledOverride === "boolean" ? String(payload.routingEnabledOverride) : "inherit";
    return b2`
      <div class="scope-control">
        <div class="button-group" aria-label="Routing scope">
          <button aria-pressed=${targetType === "global"} @click=${() => this.post({ type: "select", targetType: "global" })}>Global</button>
          <button aria-pressed=${targetType === "workspace"} @click=${() => this.post({ type: "select", targetType: "workspace" })}>Workspace</button>
        </div>
        <label>
          Routing
          <select
            aria-label="Routing enablement"
            .value=${targetType === "global" ? override === "inherit" ? "true" : override : override}
            @change=${(event) => {
      const value = event.target.value;
      this.post({
        type: "setRoutingEnabled",
        value: value === "inherit" ? null : value === "true"
      });
    }}>
            ${targetType === "workspace" ? b2`<option value="inherit">Inherit Global</option>` : A}
            <option value="true">On</option>
            <option value="false">Off</option>
          </select>
        </label>
      </div>
    `;
  }
  renderCapabilities(payload) {
    const models = Array.isArray(payload.models) ? payload.models.filter(isRecord) : [];
    const domains = Array.isArray(payload.domainTasks) ? payload.domainTasks.filter((item) => typeof item === "string") : [];
    const providers = [...new Set(models.map((model) => typeof model.providerName === "string" ? model.providerName : String(model.vendor ?? "Unknown")))];
    const text = this.filterText.trim().toLowerCase();
    const visible = models.filter((model) => {
      const vendor = typeof model.vendor === "string" ? model.vendor : "";
      const providerName = typeof model.providerName === "string" ? model.providerName : vendor;
      const name = String(model.name ?? model.id ?? "");
      const id = String(model.id ?? "");
      const assigned = Array.isArray(model.domains) ? model.domains.filter(isString) : [];
      return (!this.capabilityProvider || providerName === this.capabilityProvider) && (!this.capabilityDomain || assigned.includes(this.capabilityDomain)) && (!text || `${name} ${id} ${vendor}`.toLowerCase().includes(text));
    });
    const inventoryStatus = String(payload.inventoryStatus ?? "Unavailable");
    return b2`
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Assign model domains</h2>
            <p class="muted">Capability assignments describe a model's intended domains. Adding or removing one is saved immediately.</p>
          </div>
          <span class="saved-state">${inventoryStatus}</span>
        </div>
        <div class="filter-row" role="search" aria-label="Filter model capabilities">
          <label class="filter-control search">
            Search models
            <input
              type="search"
              placeholder="Name, ID, or provider"
              .value=${this.filterText}
              @input=${(event) => {
      this.filterText = event.target.value;
    }}>
          </label>
          <label class="filter-control">
            Provider
            <select @change=${(event) => {
      this.capabilityProvider = event.target.value;
    }}>
              <option value="">All providers</option>
              ${providers.map((provider) => b2`<option
                value=${provider}
                ?selected=${provider === this.capabilityProvider}>${provider}</option>`)}
            </select>
          </label>
          <label class="filter-control">
            Assigned domain
            <select @change=${(event) => {
      this.capabilityDomain = event.target.value;
    }}>
              <option value="">All domains</option>
              ${domains.map((domain) => b2`<option
                value=${domain}
                ?selected=${domain === this.capabilityDomain}>${domain}</option>`)}
            </select>
          </label>
        </div>
        <div class="actions aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh inventory</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "openCapabilityImport" })}>Import or export</aro-action-button>
        </div>
      </aro-card>

      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Models</h2>
            <p class="muted">${visible.length} of ${models.length} model${models.length === 1 ? "" : "s"} shown.</p>
          </div>
        </div>
        ${visible.length ? b2`<div class="provider-list">${this.renderCapabilityProviders(visible, domains)}</div>` : b2`<aro-empty-state
            heading=${models.length ? "No models match these filters" : "No models available"}
            state="empty">
            ${models.length ? "Clear a filter to show more models." : "Refresh live model inventory after signing in to a provider."}
          </aro-empty-state>`}
      </aro-card>
    `;
  }
  renderCapabilityProviders(models, domains) {
    const grouped = /* @__PURE__ */ new Map();
    for (const model of models) {
      const provider = typeof model.providerName === "string" ? model.providerName : String(model.vendor ?? "Unknown");
      grouped.set(provider, [...grouped.get(provider) ?? [], model]);
    }
    return b2`${[...grouped.entries()].map(([provider, providerModels]) => b2`
      <details class="provider" open>
        <summary>
          <strong>${provider}</strong>
          <span class="muted">${providerModels.length} model${providerModels.length === 1 ? "" : "s"}</span>
        </summary>
        <div class="provider-body">${providerModels.map((model) => this.renderCapabilityModel(model, domains))}</div>
      </details>
    `)}`;
  }
  renderCapabilityModel(model, domains) {
    const vendor = String(model.vendor ?? "");
    const id = String(model.id ?? "");
    const name = String(model.name ?? id);
    const assigned = Array.isArray(model.domains) ? model.domains.filter(isString) : [];
    const available = model.available === true;
    const availableDomains = domains.filter((domain) => !assigned.includes(domain));
    return b2`
      <article class="model-card">
        <div>
          <h3>${name}</h3>
          <p class="model-meta">${vendor} · ${id}${available ? "" : " \xB7 Saved assignment, currently unavailable"}</p>
        </div>
        <div class="domain-chips">
          ${assigned.length ? assigned.map((domain) => b2`
              <span class="chip">
                ${domain}
                <button
                  aria-label=${`Remove ${domain} from ${name}`}
                  title=${`Remove ${domain}`}
                  @click=${() => this.post({
      type: "removeModelDomain",
      vendor,
      id,
      domain
    })}>×</button>
              </span>`) : b2`<span class="muted">No domain assignments</span>`}
        </div>
        <div class="domain-editor">
          <select
            aria-label=${`Add a domain to ${name}`}
            ?disabled=${!available || availableDomains.length === 0}>
            ${availableDomains.map((domain) => b2`<option value=${domain}>${domain}</option>`)}
          </select>
          <aro-action-button
            variant="secondary"
            ?disabled=${!available || availableDomains.length === 0}
            @click=${(event) => {
      const editor = event.currentTarget.parentElement;
      const select = editor?.querySelector("select");
      if (select?.value) this.post({
        type: "addModelDomain",
        vendor,
        id,
        domain: select.value
      });
    }}>Add domain</aro-action-button>
        </div>
        <dl class="metrics">
          <div class="metric"><dt>Input / 1M</dt><dd>${formatCost(model.inputCost)}</dd></div>
          <div class="metric"><dt>Output / 1M</dt><dd>${formatCost(model.outputCost)}</dd></div>
        </dl>
      </article>
    `;
  }
  renderMatrix(payload) {
    const domains = Array.isArray(payload.domains) ? payload.domains.filter(isRecord) : [];
    const models = Array.isArray(payload.models) ? payload.models.filter(isRecord) : [];
    const targetType = payload.targetType === "workspace" ? "workspace" : "global";
    const dirty = payload.draftDirty === true;
    const inventoryStatus = String(payload.inventoryStatus ?? "Unavailable");
    const text = this.filterText.trim().toLowerCase();
    const visibleDomains = domains.filter((domain) => {
      if (!text) return true;
      const candidates = Array.isArray(domain.candidates) ? domain.candidates.filter(isRecord) : [];
      return String(domain.domain ?? "").toLowerCase().includes(text) || candidates.some((candidate) => `${String(candidate.name ?? "")} ${String(candidate.id ?? "")} ${String(candidate.vendor ?? "")}`.toLowerCase().includes(text));
    });
    return b2`
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>How Aro chooses a model</h2>
            <p class="muted">Aro ranks all enabled models for each task domain using confirmed quality, benchmark evidence, configured tie-breaks, and credits.</p>
          </div>
          <span class="saved-state">${inventoryStatus} · ${models.length} model${models.length === 1 ? "" : "s"}</span>
        </div>
        ${targetType === "workspace" ? b2`<aro-status-notice tone="info">Workspace settings inherit Global unless you override them here.</aro-status-notice>` : A}
        <div class="filter-row">
          <label class="filter-control search">
            Search domains or models
            <input
              type="search"
              placeholder="Code, provider, or model"
              .value=${this.filterText}
              @input=${(event) => {
      this.filterText = event.target.value;
    }}>
          </label>
        </div>
        <div class="actions aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh state</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "refreshInventory" })}>Refresh inventory</aro-action-button>
          <aro-action-button @click=${() => this.post({ type: "save" })}
            ?disabled=${!dirty}>Save</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "reset" })} ?disabled=${!dirty}>Reset</aro-action-button>
          <span class="saved-state">${dirty ? "Unsaved changes" : "Saved"}</span>
        </div>
      </aro-card>

      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Domain rankings</h2>
            <p class="muted">${visibleDomains.length} of ${domains.length} domains shown.</p>
          </div>
        </div>
        <div class="domain-list">${visibleDomains.map((domain) => this.renderDomain(domain))}</div>
      </aro-card>

      <aro-card>
        <h2>Model enablement</h2>
        <p class="muted">Disabled models remain visible in inventory but cannot be selected by Aro.</p>
        <div class="model-enable-list">${models.map((model) => b2`
          <label class="model-enable">
            <input
              type="checkbox"
              .checked=${model.enabled === true}
              ?disabled=${model.editable === false}
              @change=${(event) => this.post({
      type: "setModelEnabled",
      id: String(model.id ?? ""),
      vendor: String(model.vendor ?? ""),
      enabled: event.target.checked
    })}>
            <span><strong>${String(model.name ?? model.id ?? "Unknown model")}</strong><br><small>${String(model.vendor ?? "")}</small></span>
          </label>`)}
        </div>
      </aro-card>
    `;
  }
  renderDomain(domain) {
    const candidates = Array.isArray(domain.candidates) ? domain.candidates.filter(isRecord) : [];
    const excluded = Array.isArray(domain.excluded) ? domain.excluded.filter(isRecord) : [];
    const label = String(domain.domain ?? "Unknown");
    const top = candidates[0];
    return b2`
      <details class="domain-group">
        <summary>
          <span class="domain-summary">
            <strong>${label}</strong>
            <span class="muted">${candidates.length} eligible</span>
          </span>
          <span class="saved-state">${top ? `Top: ${String(top.name ?? top.id ?? "Unknown")}` : "No eligible model"}</span>
        </summary>
        ${candidates.length ? b2`<ol class="candidate-list">${candidates.map((candidate, index) => this.renderCandidate(candidate, index))}</ol>` : b2`<aro-empty-state heading="No eligible model" state="empty">
            ${String(domain.reason ?? "Selected Chat remains available as the non-matrix fallback.")}
          </aro-empty-state>`}
        ${excluded.length ? b2`<p class="excluded">${excluded.length} model${excluded.length === 1 ? "" : "s"} automatically excluded by recent quality evidence.</p>` : A}
      </details>
    `;
  }
  renderCandidate(candidate, index) {
    const name = String(candidate.name ?? candidate.id ?? "Unknown model");
    const vendor = String(candidate.vendor ?? "Unknown provider");
    const rank = typeof candidate.rank === "number" ? candidate.rank : index + 1;
    const rankReason = rankReasonLabel(candidate.rankReason);
    const score = typeof candidate.qualityScore === "number" ? candidate.qualityScore : null;
    return b2`
      <li class="candidate">
        <span class="rank" aria-label=${`Rank ${rank}`}>${rank}</span>
        <div class="candidate-copy">
          <strong>${name}</strong>
          <p class="muted">${vendor} · ${rankReason}</p>
          <p class="muted">${String(candidate.evidenceState ?? "No comparable quality evidence")}</p>
        </div>
        <div class="candidate-facts">
          <span><b>${score === null ? "\u2014" : `${score}/100`}</b> fit</span>
          <span>${formatCost(candidate.inputCost)} input / 1M</span>
          <span>${formatCost(candidate.outputCost)} output / 1M</span>
        </div>
      </li>
    `;
  }
};
AroRoutingMatrixPage.styles = [pageStyles, i`
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
      padding: 9px 12px;
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      background: var(--vscode-editorWidget-background);
    }
    .button-group, .actions, .filter-row, .model-actions, .domain-editor {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .button-group button, .scope button {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }
    .button-group button[aria-pressed="true"] {
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      border-color: var(--vscode-button-background);
    }
    .scope-control {
      display: grid;
      gap: 8px;
      min-width: 210px;
    }
    .scope-control label, .filter-control {
      display: grid;
      gap: 4px;
      font-size: 12px;
    }
    .filter-row {
      margin-top: 14px;
      align-items: end;
    }
    .filter-row input, .filter-row select {
      min-width: 180px;
    }
    .filter-row .search { min-width: min(320px, 100%); }
    .provider-list, .domain-list, .candidate-list {
      display: grid;
      gap: 10px;
    }
    .provider {
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      overflow: hidden;
    }
    .provider > summary {
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 10px 12px;
      cursor: pointer;
      background: var(--vscode-sideBar-background);
    }
    .provider-body {
      display: grid;
      gap: 8px;
      padding: 10px;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    }
    .model-card {
      display: grid;
      gap: 10px;
      padding: 12px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 5px;
      background: var(--vscode-editor-background);
    }
    .model-card h3 { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
    .model-meta { margin: 2px 0 0; color: var(--vscode-descriptionForeground); font-size: 11px; overflow-wrap: anywhere; }
    .domain-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-height: 24px;
    }
    .chip {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      padding: 2px 7px;
      border: 1px solid var(--vscode-focusBorder);
      border-radius: 999px;
      color: var(--vscode-foreground);
      background: color-mix(in srgb, var(--vscode-focusBorder) 15%, transparent);
      font-size: 11px;
    }
    .chip button {
      min-width: 18px;
      padding: 0 2px;
      border: 0;
      color: inherit;
      background: transparent;
      font-size: 14px;
    }
    .domain-editor select { min-width: 150px; }
    .metrics {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      margin: 0;
    }
    .metric {
      display: grid;
      gap: 2px;
      padding: 7px 8px;
      border-radius: 4px;
      background: var(--vscode-textCodeBlock-background);
    }
    .metric dt { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .metric dd { margin: 0; font-variant-numeric: tabular-nums; }
    .domain-group {
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      overflow: hidden;
      background: var(--vscode-editor-background);
    }
    .domain-group > summary {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 11px 13px;
      cursor: pointer;
      background: var(--vscode-sideBar-background);
    }
    .domain-summary { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
    .domain-summary strong { font-size: 14px; }
    .candidate-list { padding: 10px; margin: 0; list-style: none; }
    .candidate {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 10px;
      align-items: start;
      padding: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .candidate:first-child { border-color: var(--vscode-focusBorder); }
    .rank {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      color: var(--vscode-badge-foreground);
      background: var(--vscode-badge-background);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .candidate-copy { min-width: 0; }
    .candidate-copy strong { overflow-wrap: anywhere; }
    .candidate-copy p { margin: 3px 0 0; }
    .candidate-facts {
      display: grid;
      gap: 3px;
      justify-items: end;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .candidate-facts b { color: var(--vscode-foreground); }
    .excluded {
      margin: 0 10px 10px;
      padding: 9px 10px;
      border-left: 3px solid var(--vscode-inputValidation-warningBorder);
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-inputValidation-warningBackground);
    }
    .model-enable-list {
      display: grid;
      gap: 6px;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    }
    .model-enable {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 8px 9px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .saved-state { color: var(--vscode-descriptionForeground); font-size: 12px; }
    @media (max-width: 680px) {
      .toolbar { align-items: stretch; flex-direction: column; }
      .candidate { grid-template-columns: auto minmax(0, 1fr); }
      .candidate-facts { grid-column: 2; justify-items: start; }
      .filter-row input, .filter-row select { width: 100%; min-width: 0; }
    }
  `];
__decorateClass([
  r4()
], AroRoutingMatrixPage.prototype, "filterText", 2);
__decorateClass([
  r4()
], AroRoutingMatrixPage.prototype, "capabilityProvider", 2);
__decorateClass([
  r4()
], AroRoutingMatrixPage.prototype, "capabilityDomain", 2);
AroRoutingMatrixPage = __decorateClass([
  t("aro-routing-matrix-page")
], AroRoutingMatrixPage);
function isString(value) {
  return typeof value === "string";
}
function formatCost(value) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "\u2014";
}
function rankReasonLabel(value) {
  const reason = String(value ?? "");
  return {
    "learned-complexity": "Confirmed quality for similar complexity",
    "learned-domain": "Confirmed domain quality",
    evidence: "Benchmark evidence",
    configured: "Configured tie-break",
    credits: "Automatic \xB7 lowest credits"
  }[reason] ?? "Automatic ranking";
}
export {
  AroRoutingMatrixPage
};
/*! Bundled license information:

@lit/reactive-element/decorators/custom-element.js:
@lit/reactive-element/reactive-element.js:
@lit/reactive-element/decorators/property.js:
@lit/reactive-element/decorators/state.js:
@lit/reactive-element/decorators/event-options.js:
@lit/reactive-element/decorators/base.js:
@lit/reactive-element/decorators/query.js:
@lit/reactive-element/decorators/query-all.js:
@lit/reactive-element/decorators/query-async.js:
@lit/reactive-element/decorators/query-assigned-nodes.js:
lit-html/lit-html.js:
lit-element/lit-element.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/css-tag.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/decorators/query-assigned-elements.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/is-server.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)
*/
