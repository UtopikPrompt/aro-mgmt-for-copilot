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

// node_modules/@lit/reactive-element/css-tag.js
var t = globalThis;
var e = t.ShadowRoot && (void 0 === t.ShadyCSS || t.ShadyCSS.nativeShadow) && "adoptedStyleSheets" in Document.prototype && "replace" in CSSStyleSheet.prototype;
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
    const o7 = document.createElement("style"), n5 = t.litNonce;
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

// node_modules/lit-html/lit-html.js
var t2 = globalThis;
var i3 = (t4) => t4;
var s2 = t2.trustedTypes;
var e3 = s2 ? s2.createPolicy("lit-html", { createHTML: (t4) => t4 }) : void 0;
var h2 = "$lit$";
var o3 = `lit$${Math.random().toFixed(9).slice(2)}$`;
var n3 = "?" + o3;
var r3 = `<${n3}>`;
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
  return void 0 !== e3 ? e3.createHTML(i5) : i5;
}
var N = (t4, i5) => {
  const s4 = t4.length - 1, e5 = [];
  let n5, l3 = 2 === i5 ? "<svg>" : 3 === i5 ? "<math>" : "", c4 = v;
  for (let i6 = 0; i6 < s4; i6++) {
    const s5 = t4[i6];
    let a3, u3, d3 = -1, f3 = 0;
    for (; f3 < s5.length && (c4.lastIndex = f3, u3 = c4.exec(s5), null !== u3); ) f3 = c4.lastIndex, c4 === v ? "!--" === u3[1] ? c4 = _ : void 0 !== u3[1] ? c4 = m : void 0 !== u3[2] ? (y2.test(u3[2]) && (n5 = RegExp("</" + u3[2], "g")), c4 = p2) : void 0 !== u3[3] && (c4 = p2) : c4 === p2 ? ">" === u3[0] ? (c4 = n5 ?? v, d3 = -1) : void 0 === u3[1] ? d3 = -2 : (d3 = c4.lastIndex - u3[2].length, a3 = u3[1], c4 = void 0 === u3[3] ? p2 : '"' === u3[3] ? $ : g) : c4 === $ || c4 === g ? c4 = p2 : c4 === _ || c4 === m ? c4 = v : (c4 = p2, n5 = void 0);
    const x2 = c4 === p2 && t4[i6 + 1].startsWith("/>") ? " " : "";
    l3 += c4 === v ? s5 + r3 : d3 >= 0 ? (e5.push(a3), s5.slice(0, d3) + h2 + s5.slice(d3) + o3 + x2) : s5 + o3 + (-2 === d3 ? i6 : x2);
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
          const i6 = v2[a3++], s4 = r6.getAttribute(t5).split(o3), e6 = /([.?@])?(.*)/.exec(i6);
          d3.push({ type: 1, index: l3, name: e6[2], strings: s4, ctor: "." === e6[1] ? I : "?" === e6[1] ? L : "@" === e6[1] ? z : H }), r6.removeAttribute(t5);
        } else t5.startsWith(o3) && (d3.push({ type: 6, index: l3 }), r6.removeAttribute(t5));
        if (y2.test(r6.tagName)) {
          const t5 = r6.textContent.split(o3), i6 = t5.length - 1;
          if (i6 > 0) {
            r6.textContent = s2 ? s2.emptyScript : "";
            for (let s4 = 0; s4 < i6; s4++) r6.append(t5[s4], c3()), P.nextNode(), d3.push({ type: 2, index: ++l3 });
            r6.append(t5[i6], c3());
          }
        }
      } else if (8 === r6.nodeType) if (r6.data === n3) d3.push({ type: 2, index: l3 });
      else {
        let t5 = -1;
        for (; -1 !== (t5 = r6.data.indexOf(o3, t5 + 1)); ) d3.push({ type: 7, index: l3 }), t5 += o3.length - 1;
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
var B = t2.litHtmlPolyfillSupport;
B?.(S2, k), (t2.litHtmlVersions ??= []).push("3.3.3");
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
var o4 = s3.litElementPolyfillSupport;
o4?.({ LitElement: i4 });
(s3.litElementVersions ??= []).push("4.2.2");

// node_modules/@lit/reactive-element/decorators/custom-element.js
var t3 = (t4) => (e5, o6) => {
  void 0 !== o6 ? o6.addInitializer(() => {
    customElements.define(t4, e5);
  }) : customElements.define(t4, e5);
};

// node_modules/@lit/reactive-element/decorators/property.js
var o5 = { attribute: true, type: String, converter: u, reflect: false, hasChanged: f };
var r4 = (t4 = o5, e5, r6) => {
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
function n4(t4) {
  return (e5, o6) => "object" == typeof o6 ? r4(t4, e5, o6) : ((t5, e6, o7) => {
    const r6 = e6.hasOwnProperty(o7);
    return e6.constructor.createProperty(o7, t5), r6 ? Object.getOwnPropertyDescriptor(e6, o7) : void 0;
  })(t4, e5, o6);
}

// node_modules/@lit/reactive-element/decorators/state.js
function r5(r6) {
  return n4({ ...r6, state: true, attribute: false });
}

// src/evolution-filtering.ts
function proposalText(value) {
  return String(value ?? "").toLowerCase();
}
function filterEvolutionProposals(proposals, filter) {
  const query = filter.search.trim().toLowerCase();
  return proposals.filter((proposal) => {
    if (filter.tab === "Agents" && (proposal.category !== "Agent" || proposal.type === "Publication")) return false;
    if (filter.tab === "Skills" && (proposal.category !== "Skill" || proposal.type === "Publication")) return false;
    if (filter.tab === "Publishing" && proposal.type !== "Publication") return false;
    if (filter.status !== "all" && proposal.status !== filter.status) return false;
    if (filter.kind !== "all" && proposal.type !== filter.kind) return false;
    return !query || [
      proposal.name,
      proposal.reason,
      proposal.source,
      proposal.evidence
    ].some((value) => proposalText(value).includes(query));
  });
}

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
  n4({ type: String })
], AroActionButton.prototype, "variant", 2);
__decorateClass([
  n4({ type: Boolean })
], AroActionButton.prototype, "disabled", 2);
AroActionButton = __decorateClass([
  t3("aro-action-button")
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
  t3("aro-badge")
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
  t3("aro-card")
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
  t3("aro-data-table")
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
  n4({ type: String })
], AroDialog.prototype, "label", 2);
AroDialog = __decorateClass([
  t3("aro-dialog")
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
  n4({ type: String })
], AroEmptyState.prototype, "heading", 2);
AroEmptyState = __decorateClass([
  t3("aro-empty-state")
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
  t3("aro-page")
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
  n4({ type: String })
], AroPageHeader.prototype, "heading", 2);
AroPageHeader = __decorateClass([
  t3("aro-page-header")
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
  n4({ type: String })
], AroSectionHeader.prototype, "heading", 2);
AroSectionHeader = __decorateClass([
  t3("aro-section-header")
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
  n4({ type: String })
], AroStatusNotice.prototype, "tone", 2);
AroStatusNotice = __decorateClass([
  t3("aro-status-notice")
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
  t3("aro-toolbar")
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
  n4({ attribute: false })
], AroLitPage.prototype, "state", 2);
__decorateClass([
  r5()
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

// src/webviews/pages/evolution.ts
var AroEvolutionPage = class extends AroLitPage {
  constructor() {
    super(...arguments);
    this.pageId = "evolution";
    this.activeTab = "Agents";
    this.search = "";
    this.status = "all";
    this.kind = "all";
  }
  updated(changed) {
    if (!changed.has("state")) return;
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const hostTab = isRecord(payload.uiState) ? payload.uiState.activeTab : null;
    if (hostTab === "Agents" || hostTab === "Skills" || hostTab === "Publishing") {
      this.activeTab = hostTab;
    }
  }
  setTab(tab) {
    this.activeTab = tab;
    this.post({ type: "setTab", tab });
  }
  keyboardTabs(event, index) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = ["Agents", "Skills", "Publishing"];
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    this.setTab(tabs[next] ?? "Agents");
    void this.updateComplete.then(() => this.shadowRoot?.querySelectorAll(".aro-tab")[next]?.focus());
  }
  render() {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const proposals = Array.isArray(payload.proposals) ? payload.proposals.filter(isRecord) : [];
    const uiState = isRecord(payload.uiState) ? payload.uiState : {};
    const selectedId = typeof uiState.selectedId === "string" ? uiState.selectedId : "";
    const selected = uiState.detailOpen === true ? proposals.find((proposal) => proposal.id === selectedId) : void 0;
    const review = proposals.filter((proposal) => proposal.status === "review").length;
    const updates = proposals.filter((proposal) => proposal.type === "Update").length;
    const publication = proposals.filter((proposal) => proposal.type === "Publication").length;
    const visible = filterEvolutionProposals(proposals, {
      tab: this.activeTab,
      status: this.status,
      kind: this.kind,
      search: this.search
    });
    return this.renderPage("Aro Evolution", b2`
      <section class="evolution-overview" aria-labelledby="evolution-summary-title">
        <div>
          <h2 id="evolution-summary-title">Aro proposal review queue</h2>
          <p>Review capabilities Aro proposes from workspace requests and recorded usage. Approving a real agent or skill proposal asks where to install its proposed definition.</p>
        </div>
        <div class="evolution-stats" aria-label="Evolution dashboard summary">
          <div class="evolution-stat"><strong>${review}</strong><span>Needs review</span></div>
          <div class="evolution-stat"><strong>${proposals.length}</strong><span>Total proposals</span></div>
          <div class="evolution-stat"><strong>${updates}</strong><span>Updates</span></div>
          <div class="evolution-stat"><strong>${publication}</strong><span>Marketplace</span></div>
        </div>
      </section>
      ${isRecord(payload.developmentSamples) && payload.developmentSamples.enabled === true ? b2`<aro-status-notice class="sample-heading" tone="attention"
            detail="Development-only sample fixture">
            ${Number(payload.developmentSamples.count ?? 0) > 0 ? `${String(payload.developmentSamples.count)} explicit Evolution samples are in view. Approving an Agent or Skill sample asks for a scope and writes its real proposed definition; its review status is ephemeral and not persisted. Publication samples are review-only, and samples cannot create GitHub drafts. Disable aro-mgmt.evolution.developmentSamples or remove them with npm run dev:clean.` : String(payload.developmentSamples.reason ?? "Development Evolution samples are unavailable.")}
          </aro-status-notice>` : null}
      ${isRecord(payload.proposalStore) && payload.proposalStore.readOnly === true ? b2`<aro-status-notice tone="attention">
            ${String(payload.proposalStore.reason ?? "Persisted proposals are unavailable.")}
            ${String(payload.proposalStore.action ?? "")}
          </aro-status-notice>` : null}
      <section class="evolution-workspace" aria-label="Proposal review dashboard">
        <div class="content-nav">
          <div class="aro-tabs" role="tablist" aria-label="Proposal categories">
            ${["Agents", "Skills", "Publishing"].map((tab, index) => b2`
              <button class="aro-tab" type="button" role="tab"
                aria-selected=${this.activeTab === tab}
                tabindex=${this.activeTab === tab ? 0 : -1}
                @click=${() => this.setTab(tab)}
                @keydown=${(event) => this.keyboardTabs(event, index)}>
                ${tab} (${tab === "Agents" ? proposals.filter((proposal) => proposal.category === "Agent" && proposal.type !== "Publication").length : tab === "Skills" ? proposals.filter((proposal) => proposal.category === "Skill" && proposal.type !== "Publication").length : publication})
              </button>`)}
          </div>
          <p class="queue-note">Review only · nothing is published automatically</p>
        </div>
        <div class="queue-tools" aria-label="Proposal filters">
          <label>Search proposals
            <input type="search" .value=${this.search}
              @input=${(event) => {
      this.search = event.target.value;
    }}>
          </label>
          <label>Type
            <select @change=${(event) => {
      this.kind = event.target.value;
    }}>
              ${["all", "New", "Update", "Publication"].map((kind) => b2`<option value=${kind} ?selected=${this.kind === kind}>${kind === "all" ? "All types" : kind}</option>`)}
            </select>
          </label>
          <label>Status
            <select @change=${(event) => {
      this.status = event.target.value;
    }}>
              ${["review", "approved", "dismissed", "all"].map((status) => b2`<option value=${status} ?selected=${this.status === status}>${status === "all" ? "All statuses" : status[0]?.toUpperCase() + status.slice(1)}</option>`)}
            </select>
          </label>
        </div>
        ${visible.length ? b2`<div class="proposal-list">${visible.map((proposal) => this.renderProposal(proposal, selectedId))}</div>` : b2`<div class="proposal-list">
              <aro-empty-state heading="No proposals match" state="empty">
                ${proposals.length ? "Change the search or filters to review a different set." : "Aro has not recorded enough real request or usage evidence to propose a capability change."}
              </aro-empty-state>
            </div>`}
      </section>
      ${selected ? this.renderDetail(selected) : null}
    `);
  }
  renderProposal(proposal, selectedId) {
    const id = String(proposal.id ?? "");
    const status = String(proposal.status ?? "review");
    const type = String(proposal.type ?? "New");
    const developmentSample = proposal.developmentSample === true;
    const purpose = this.proposalText(
      proposal,
      "purpose",
      "Purpose unavailable. Review the details before deciding."
    );
    return b2`<article class="proposal-card proposal-type-${type.toLowerCase()} ${developmentSample ? "development-sample" : ""} ${id === selectedId ? "selected" : ""}">
      <div class="card-heading">
        <h3>${String(proposal.name ?? "Untitled proposal")}</h3>
        <div class="badges">
          ${developmentSample ? b2`<aro-badge>Sample · Dev only</aro-badge>` : null}
          <aro-badge>${type}</aro-badge>
          <aro-badge>${String(proposal.category ?? "Proposal")}</aro-badge>
          <aro-badge>${status}</aro-badge>
        </div>
      </div>
      <p class="proposal-purpose">${purpose}</p>
      <dl class="proposal-facts">
        ${this.renderFact("Capability / workflow", proposal.capabilitySummary, "Capability summary unavailable.")}
        ${this.renderFact("Use it when", proposal.intendedUse, "Trigger or intended use unavailable.")}
        ${this.renderFact("Expected outcome", proposal.expectedOutcome, "Expected outcome unavailable.")}
        ${type === "Update" ? this.renderFact("What changes", proposal.changeSummary, "Change summary unavailable.") : null}
      </dl>
      <div class="card-footer">
        <small class="source-line">${developmentSample ? type === "Publication" ? "Development sample: review is ephemeral and publication remains review-only." : "Development sample: approval installs the proposed definition; review status is ephemeral." : type === "Publication" ? "Reviewing records a publication decision only; nothing is published automatically." : "Approve installs the proposed definition after choosing Workspace or User scope."}</small>
        <div class="card-actions">
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "selectItem", id })}>Review</aro-action-button>
          ${status === "review" ? b2`<aro-action-button @click=${() => this.post({ type: "approveProposal", id })}>Approve</aro-action-button>` : status === "dismissed" ? b2`<aro-action-button @click=${() => this.post({ type: "restoreProposal", id })}>Restore</aro-action-button>` : null}
          ${status !== "dismissed" ? b2`<aro-action-button variant="secondary" @click=${() => this.post({ type: "dismissProposal", id })}>Dismiss</aro-action-button>` : null}
        </div>
      </div>
    </article>`;
  }
  renderDetail(proposal) {
    const id = String(proposal.id ?? "");
    const type = String(proposal.type ?? "New");
    const status = String(proposal.status ?? "review");
    const developmentSample = proposal.developmentSample === true;
    const detailEntries = [
      ["Sample status", developmentSample ? "Development-only fixture; never persisted as a proposal." : null],
      ["Reason", proposal.reason],
      ["Source", proposal.source],
      ["Evidence", proposal.evidence],
      ["Capability fingerprint", proposal.capabilityFingerprint],
      ["Evidence privacy", proposal.evidencePrivacy],
      ["Purpose", proposal.purpose],
      ["Current behavior", proposal.currentBehavior],
      ["Proposed behavior", proposal.proposedBehavior],
      ["Scope", proposal.scope],
      ["Impact", proposal.impact],
      ["Usage", proposal.usage],
      ["Success rate", typeof proposal.successRate === "number" ? `${Math.round(proposal.successRate * 100)}%` : null],
      ["Positive feedback", proposal.positiveFeedback],
      ["Destination", proposal.destination],
      ["Updated", this.displayDate(proposal.updatedAt)]
    ];
    return b2`<aro-dialog class="detail-dialog" label=${`${String(proposal.name)} proposal details`}>
      <header class="dialog-header">
        <div>
          <div class="badges">
            ${developmentSample ? b2`<aro-badge>Sample · Dev only</aro-badge>` : null}
            <aro-badge>${type}</aro-badge>
            <aro-badge>${String(proposal.category)}</aro-badge>
            <aro-badge>${status}</aro-badge>
          </div>
          <h2>${String(proposal.name)}</h2>
          <p class="dialog-purpose">${this.proposalText(
      proposal,
      "purpose",
      "Purpose unavailable. No additional purpose was supplied."
    )}</p>
        </div>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
      </header>
      <div class="dialog-body">
        <section class="review-summary" aria-label="Proposal summary">
          ${this.renderSummaryItem("Capability / workflow", proposal.capabilitySummary, "Capability summary unavailable.")}
          ${this.renderSummaryItem("Intended trigger or use", proposal.intendedUse, "Trigger or intended use unavailable.")}
          ${this.renderSummaryItem("Expected outcome", proposal.expectedOutcome, "Expected outcome unavailable.")}
          ${type === "Update" ? this.renderSummaryItem("Change summary", proposal.changeSummary, "Change summary unavailable.") : null}
        </section>
        <p class="safety-note">${developmentSample ? type === "Publication" ? "Approve or dismiss records an ephemeral publication review decision. No definition is installed, and nothing is published." : "Approve asks for Workspace or User scope, then writes the proposed definition. The sample review status is ephemeral; nothing is published automatically." : type === "Publication" ? "Approve or dismiss records a publication review decision only. Nothing is installed or published automatically." : "Approve asks for Workspace or User scope, then creates or updates the proposed definition and records the review. Nothing is published automatically."}</p>
        <details class="advanced-details">
          <summary>Details</summary>
          <div class="advanced-content">
            ${detailEntries.filter(([, value]) => value != null).map(([label, value]) => b2`<section><h3>${label}</h3><p>${value === "" ? "Not provided." : String(value)}</p></section>`)}
          </div>
        </details>
        <details class="raw-definition">
          <summary>Raw definition</summary>
          <div class="definition-grid">
            ${this.renderDefinition(
      "Current",
      proposal.currentDefinition,
      type === "New" ? `Unavailable: this is a New ${String(proposal.category ?? "capability")} proposal, so no current definition is expected.` : "Current definition unavailable."
    )}
            ${this.renderDefinition(
      "Proposed",
      proposal.proposedDefinition,
      "Proposed definition unavailable; no definition was included with this proposal."
    )}
          </div>
        </details>
      </div>
      <footer class="dialog-footer">
        ${status === "review" ? b2`<aro-action-button @click=${() => this.post({ type: "approveProposal", id })}>Approve</aro-action-button>` : status === "dismissed" ? b2`<aro-action-button @click=${() => this.post({ type: "restoreProposal", id })}>Restore</aro-action-button>` : null}
        ${status !== "dismissed" ? b2`<aro-action-button variant="secondary" @click=${() => this.post({ type: "dismissProposal", id })}>Dismiss</aro-action-button>` : null}
      </footer>
    </aro-dialog>`;
  }
  renderFact(label, value, unavailable) {
    return b2`<div><dt>${label}</dt><dd class=${typeof value === "string" && value.trim() ? "" : "unavailable"}>
      ${typeof value === "string" && value.trim() ? value : unavailable}
    </dd></div>`;
  }
  renderSummaryItem(label, value, unavailable) {
    return b2`<section class="review-summary-item">
      <h3>${label}</h3>
      <p class=${typeof value === "string" && value.trim() ? "" : "unavailable"}>
        ${typeof value === "string" && value.trim() ? value : unavailable}
      </p>
    </section>`;
  }
  renderDefinition(label, value, unavailable) {
    return b2`<section class="definition-pane">
      <h3>${label} definition</h3>
      ${typeof value === "string" && value.trim() ? b2`<pre>${value}</pre>` : b2`<p class="unavailable">${unavailable}</p>`}
    </section>`;
  }
  proposalText(proposal, key, unavailable) {
    const value = proposal[key];
    return typeof value === "string" && value.trim() ? value : unavailable;
  }
  displayDate(value) {
    return typeof value === "string" && value ? value.slice(0, 10) : "No date";
  }
};
AroEvolutionPage.styles = [pageStyles, i`
    .evolution-overview,
    .evolution-workspace {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--aro-raised, var(--vscode-editorWidget-background));
    }
    .evolution-overview {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 18px;
      align-items: center;
      margin-bottom: 14px;
      padding: 16px 18px;
    }
    .evolution-overview h2 { margin: 0 0 3px; }
    .evolution-overview p { max-width: 720px; margin: 0; color: var(--vscode-descriptionForeground); }
    .evolution-stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(82px, 1fr));
      min-width: 0;
      gap: 8px;
    }
    .evolution-stat {
      min-width: 0;
      padding: 8px 10px;
      border-left: 2px solid var(--aro-info, var(--vscode-focusBorder));
      background: var(--vscode-editor-background);
    }
    .evolution-stat strong { display: block; font-size: 19px; line-height: 1.1; }
    .evolution-stat span { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .evolution-workspace { overflow: visible; }
    .content-nav {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px 0;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .content-nav .aro-tabs { margin-bottom: 0; min-width: 0; }
    .queue-note { margin: 0 0 10px; color: var(--vscode-descriptionForeground); font-size: 11px; }
    .queue-tools {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) minmax(135px, auto) minmax(135px, auto);
      gap: 8px;
      padding: 14px 16px 0;
    }
    .queue-tools label { margin: 0; }
    .queue-tools input,
    .queue-tools select { min-width: 0; }
    .proposal-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      width: 100%;
      gap: 12px;
      padding: 14px 16px 16px;
      box-sizing: border-box;
    }
    .proposal-card {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      padding: 14px;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
      box-sizing: border-box;
    }
    .proposal-card.selected { border-color: var(--vscode-focusBorder); }
    .proposal-card.development-sample {
      border-style: dashed;
      border-color: var(--vscode-charts-purple);
    }
    .sample-heading { margin-bottom: 14px; }
    .card-heading,
    .card-footer {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .card-heading { min-width: 0; }
    .card-heading h3 {
      flex: 1 1 180px;
      min-width: 0;
      margin: 0;
      font-size: 15px;
      overflow-wrap: anywhere;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      min-width: 0;
      max-width: 100%;
      gap: 4px;
    }
    .proposal-type-publication { border-left: 3px solid var(--vscode-charts-blue); padding-left: 11px; }
    .proposal-type-update { border-left: 3px solid var(--vscode-charts-orange); padding-left: 11px; }
    .proposal-purpose {
      margin: 10px 0;
      color: var(--vscode-foreground);
      font-size: 13px;
      font-weight: 600;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .proposal-facts {
      display: grid;
      gap: 7px;
      margin: 0;
    }
    .proposal-facts > div {
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      gap: 10px;
      min-width: 0;
    }
    .proposal-facts dt {
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      font-weight: 600;
    }
    .proposal-facts dd {
      min-width: 0;
      margin: 0;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    .source-line { margin: 0; color: var(--vscode-descriptionForeground); }
    .unavailable { color: var(--vscode-descriptionForeground); font-style: italic; }
    .card-footer {
      align-items: center;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      min-width: 0;
      max-width: 100%;
      gap: 6px;
    }
    .card-actions > aro-action-button { max-width: 100%; }
    .detail-dialog { --aro-dialog-width: min(720px, calc(100vw - 40px)); max-width: 100vw; }
    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .dialog-header > div { min-width: 0; }
    .dialog-header h2 { margin: 5px 0 0; overflow-wrap: anywhere; }
    .dialog-purpose {
      margin: 7px 0 0;
      color: var(--vscode-foreground);
      line-height: 1.45;
    }
    .dialog-body {
      display: grid;
      max-height: calc(100vh - 190px);
      max-height: calc(100dvh - 190px);
      overflow-y: auto;
      padding: 4px 18px 12px;
    }
    .review-summary {
      display: grid;
      gap: 0;
      padding: 6px 0;
    }
    .review-summary-item { padding: 11px 0; border-bottom: 1px solid var(--vscode-widget-border); }
    .review-summary-item h3 { margin: 0 0 4px; font-size: 12px; color: var(--vscode-descriptionForeground); }
    .review-summary-item p { margin: 0; line-height: 1.45; overflow-wrap: anywhere; }
    .safety-note {
      margin: 10px 0 2px;
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      line-height: 1.45;
    }
    .advanced-details,
    .raw-definition {
      margin-top: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      background: var(--vscode-editorWidget-background);
    }
    .advanced-details > summary,
    .raw-definition > summary { padding: 9px 11px; font-weight: 600; }
    .advanced-content { display: grid; padding: 2px 11px 10px; }
    .advanced-content section {
      padding: 9px 0;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .advanced-content section:last-child { border-bottom: 0; }
    .advanced-content h3 { margin: 0 0 4px; font-size: 12px; }
    .advanced-content p { margin: 0; overflow-wrap: anywhere; }
    .definition-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      padding: 0 11px 11px;
    }
    .definition-pane {
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .definition-pane h3 { margin: 0 0 7px; font-size: 12px; }
    .definition-pane pre {
      max-height: 280px;
      margin: 0;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font: 11px/1.45 var(--vscode-editor-font-family);
    }
    .dialog-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 18px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    @media (max-width: 900px) {
      .evolution-overview { grid-template-columns: 1fr; }
    }
    @media (max-width: 700px) {
      .evolution-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .content-nav { align-items: flex-start; flex-direction: column; }
      .queue-note { margin-top: -5px; }
      .queue-tools { grid-template-columns: 1fr; }
      .card-footer { align-items: stretch; flex-direction: column; }
      .card-actions { justify-content: flex-start; }
      .definition-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 440px) {
      .evolution-overview, .proposal-list, .queue-tools { padding-left: 12px; padding-right: 12px; }
      .card-heading { flex-direction: column; }
      .badges { justify-content: flex-start; }
      .card-actions { justify-content: stretch; width: 100%; }
      .card-actions > aro-action-button { flex: 1 1 100px; }
      .detail-dialog { --aro-dialog-width: 100vw; max-width: 100%; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 14px; }
      .dialog-header { flex-direction: column; }
      .dialog-header > aro-action-button,
      .dialog-footer > * { width: 100%; }
      .proposal-facts > div { grid-template-columns: 1fr; gap: 2px; }
    }
    @media (max-width: 300px) {
      .evolution-overview { padding: 10px; }
      .evolution-stats { grid-template-columns: 1fr; }
      .evolution-stat { padding: 7px 8px; }
      .queue-tools, .proposal-list { padding-inline: 8px; }
      .proposal-card { padding: 10px; }
      .card-actions { display: grid; grid-template-columns: 1fr; }
      .card-actions > aro-action-button { width: 100%; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 10px; }
    }
  `];
__decorateClass([
  r5()
], AroEvolutionPage.prototype, "activeTab", 2);
__decorateClass([
  r5()
], AroEvolutionPage.prototype, "search", 2);
__decorateClass([
  r5()
], AroEvolutionPage.prototype, "status", 2);
__decorateClass([
  r5()
], AroEvolutionPage.prototype, "kind", 2);
AroEvolutionPage = __decorateClass([
  t3("aro-evolution-page")
], AroEvolutionPage);
export {
  AroEvolutionPage
};
/*! Bundled license information:

@lit/reactive-element/css-tag.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/reactive-element.js:
lit-html/lit-html.js:
lit-element/lit-element.js:
@lit/reactive-element/decorators/custom-element.js:
@lit/reactive-element/decorators/property.js:
@lit/reactive-element/decorators/state.js:
@lit/reactive-element/decorators/event-options.js:
@lit/reactive-element/decorators/base.js:
@lit/reactive-element/decorators/query.js:
@lit/reactive-element/decorators/query-all.js:
@lit/reactive-element/decorators/query-async.js:
@lit/reactive-element/decorators/query-assigned-nodes.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/is-server.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/decorators/query-assigned-elements.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)
*/
