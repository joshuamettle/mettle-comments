import { useCallback as e, useEffect as t, useMemo as n, useRef as r, useState as i } from "react";
import { createPortal as a } from "react-dom";
import { IconCheck as o, IconEye as s, IconLogin as ee, IconMessagePlus as c, IconMessages as l, IconPlus as u, IconTrash as d, IconUserPlus as f, IconX as p } from "@tabler/icons-react";
import { createClient as m } from "@supabase/supabase-js";
import { Fragment as h, jsx as g, jsxs as _ } from "react/jsx-runtime";
// src/mettle-comments/supabaseApi.js
var v = "id, project, origin, page, anchor, resolved, resolved_by, created_by, created_at, comments(id, author_id, author_name, body, mentions, created_at)";
function y(e) {
	return {
		id: e.id,
		project: e.project,
		origin: e.origin,
		page: e.page,
		anchor: e.anchor,
		resolved: e.resolved,
		resolvedBy: e.resolved_by,
		createdBy: e.created_by,
		createdAt: Date.parse(e.created_at),
		comments: (e.comments || []).map((e) => ({
			id: e.id,
			author: {
				id: e.author_id,
				name: e.author_name
			},
			body: e.body,
			mentions: e.mentions || [],
			createdAt: Date.parse(e.created_at)
		})).sort((e, t) => e.createdAt - t.createdAt)
	};
}
function b({ data: e, error: t }) {
	if (t) throw Error(t.message);
	return e;
}
function x(e) {
	let t = e?.message || "";
	return /signups? not allowed|otp_disabled|user not found/i.test(t) || e?.code === "otp_disabled" ? "That email hasn't been invited yet. Ask a teammate to invite you." : /rate limit|too many/i.test(t) ? "Too many sign-in emails were sent. Please wait a few minutes and try again." : t || "Something went wrong.";
}
function S(e, t) {
	let n = m(e, t);
	async function r(e) {
		let t = b(await n.from("threads").select(v).eq("id", e).maybeSingle());
		return t ? y(t) : null;
	}
	return {
		auth: {
			async currentUser() {
				let { data: e } = await n.auth.getSession();
				return e.session?.user ?? null;
			},
			onChange(e) {
				let { data: t } = n.auth.onAuthStateChange((t, n) => e(n?.user ?? null));
				return () => t.subscription.unsubscribe();
			},
			async sendLink(e) {
				let { error: t } = await n.auth.signInWithOtp({
					email: e,
					options: {
						shouldCreateUser: !1,
						emailRedirectTo: window.location.origin + window.location.pathname
					}
				});
				if (t) throw Error(x(t));
			},
			async signOut() {
				await n.auth.signOut();
			}
		},
		async getProfile(e) {
			return b(await n.from("profiles").select("id, name").eq("id", e).maybeSingle());
		},
		async saveName(e, t) {
			b(await n.from("profiles").update({ name: t }).eq("id", e));
		},
		async listMembers() {
			return b(await n.from("profiles").select("id, name").order("name"));
		},
		async invite(e) {
			let { data: t, error: r } = await n.functions.invoke("invite-member", { body: { email: e } });
			if (r) {
				let e = await r.context?.json?.().catch(() => null);
				throw Error(e?.error || r.message);
			}
			return t;
		},
		async list(e) {
			return b(await n.from("threads").select(v).eq("project", e).order("created_at")).map(y).filter((e) => e.comments.length > 0);
		},
		async create({ project: e, page: t, anchor: i, body: a, mentions: o = [] }) {
			return r(b(await n.rpc("create_thread", {
				p_project: e,
				p_origin: window.location.origin,
				p_page: t,
				p_anchor: i,
				p_body: a,
				p_mentions: o
			})));
		},
		async reply(e, t, i = []) {
			return b(await n.from("comments").insert({
				thread_id: e,
				body: t,
				mentions: i
			})), r(e);
		},
		async setResolved(e, t, i) {
			return b(await n.from("threads").update({
				resolved: t,
				resolved_by: t && i ? {
					id: i.id,
					name: i.name
				} : null
			}).eq("id", e)), r(e);
		},
		async deleteThread(e) {
			if (!b(await n.from("threads").delete().eq("id", e).select("id")).length) throw Error("Only the person who started a thread can delete it.");
		},
		async deleteComment(e, t) {
			if (!b(await n.from("comments").delete().eq("id", t).select("id")).length) throw Error("You can only delete your own comments.");
			return r(e);
		},
		subscribe(e, { onOpen: t, onError: i } = {}) {
			let a = /* @__PURE__ */ new Map(), o = (t) => {
				clearTimeout(a.get(t)), a.set(t, setTimeout(async () => {
					a.delete(t);
					try {
						let n = await r(t);
						n && n.comments.length > 0 ? e({
							type: "thread",
							thread: n
						}) : n || e({
							type: "delete",
							id: t
						});
					} catch {}
				}, 60));
			}, s = n.channel("mettle-comments").on("postgres_changes", {
				event: "*",
				schema: "public",
				table: "threads"
			}, (t) => {
				t.eventType === "DELETE" ? e({
					type: "delete",
					id: t.old.id
				}) : o(t.new.id);
			}).on("postgres_changes", {
				event: "*",
				schema: "public",
				table: "comments"
			}, (t) => {
				let n = t.eventType === "DELETE" ? t.old.thread_id : t.new.thread_id;
				n ? o(n) : e({ type: "reload" });
			}).subscribe((e) => {
				e === "SUBSCRIBED" ? t?.() : (e === "CHANNEL_ERROR" || e === "TIMED_OUT" || e === "CLOSED") && i?.();
			});
			return () => {
				a.forEach(clearTimeout), n.removeChannel(s);
			};
		}
	};
}
// src/mettle-comments/anchor.js
function C(e) {
	try {
		return document.querySelectorAll(e).length === 1;
	} catch {
		return !1;
	}
}
function w(e) {
	if (!e || e === document.body || e === document.documentElement) return null;
	let t = e.getAttribute("data-comment-id");
	if (t) {
		let e = `[data-comment-id="${CSS.escape(t)}"]`;
		if (C(e)) return e;
	}
	if (e.id && C(`#${CSS.escape(e.id)}`)) return `#${CSS.escape(e.id)}`;
	let n = [], r = e;
	for (; r && r.nodeType === 1 && r !== document.body;) {
		if (r.id && C(`#${CSS.escape(r.id)}`)) return n.unshift(`#${CSS.escape(r.id)}`), n.join(" > ");
		let t = r !== e && r.getAttribute("data-comment-id");
		if (t && C(`[data-comment-id="${CSS.escape(t)}"]`)) return n.unshift(`[data-comment-id="${CSS.escape(t)}"]`), n.join(" > ");
		let i = r.tagName.toLowerCase(), a = r.parentElement;
		if (a) {
			let e = [...a.children].filter((e) => e.tagName === r.tagName);
			e.length > 1 && (i += `:nth-of-type(${e.indexOf(r) + 1})`);
		}
		n.unshift(i), r = a;
	}
	return `body > ${n.join(" > ")}`;
}
function T(e) {
	return (e.innerText || e.textContent || "").replace(/\s+/g, " ").trim();
}
function te(e) {
	return T(e).slice(0, 80);
}
function ne(e) {
	if (!e || e === document.body || e === document.documentElement) return "page";
	let t = e.tagName.toLowerCase(), n = e.querySelector?.("h1, h2, h3, h4, h5, h6"), r = (e.getAttribute("aria-label") || e.alt || n && T(n) || T(e)).replace(/\s+/g, " ").trim();
	return r ? `${t} “${r.length > 32 ? `${r.slice(0, 32)}…` : r}”` : t;
}
var E = 80, D = (e) => e.replace(/\s+/g, ""), O = (e, t) => {
	let n = D(t);
	if (!n) return !1;
	let r = D(e.innerText || e.textContent || "");
	return t.length >= E ? r.startsWith(n) : r === n;
}, k = (e) => !e.closest("[data-mettle-ui]");
function A(e) {
	let t = D(T(e)), n = e.parentElement;
	for (let e = 0; n && n !== document.body && e < 8; e++, n = n.parentElement) {
		let e = te(n);
		if (!e || D(T(n)) === t) continue;
		let r = n.tagName.toLowerCase();
		if ([...document.querySelectorAll(r)].filter((t) => k(t) && O(t, e)).length === 1) return {
			contextTag: r,
			context: e
		};
	}
	return {};
}
function re(e, t) {
	if (!t.context) return !0;
	for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (n.tagName.toLowerCase() === t.contextTag && O(n, t.context)) return !0;
	return !1;
}
function j(e) {
	return [...document.querySelectorAll(e.tag || "*")].filter((t) => k(t) && O(t, e.text) && re(t, e));
}
function ie(e, t, n) {
	let r = w(e), i = r ? e.getBoundingClientRect() : null, a = r ? {
		tag: e.tagName.toLowerCase(),
		text: te(e) || void 0,
		...A(e)
	} : {}, o = a.text ? Math.max(0, j(a).indexOf(e)) : void 0;
	return {
		selector: r,
		...a,
		nth: o,
		label: ne(e),
		offsetX: i && i.width ? (t - i.left) / i.width : 0,
		offsetY: i && i.height ? (n - i.top) / i.height : 0,
		pageX: t + window.scrollX,
		pageY: n + window.scrollY
	};
}
function M(e) {
	if (!e.selector) return null;
	let t = null;
	try {
		t = document.querySelector(e.selector);
	} catch {}
	if (!e.text || t && O(t, e.text) && re(t, e)) return t;
	let n = j(e);
	return e.context ? n[0] ?? null : n[e.nth ?? 0] ?? null;
}
function N(e) {
	let t = e.getBoundingClientRect();
	return (t.width > 0 || t.height > 0) && e.getClientRects().length > 0;
}
function ae(e) {
	let t = M(e);
	if (t && N(t)) {
		let n = t.getBoundingClientRect();
		return {
			x: n.left + window.scrollX + e.offsetX * n.width,
			y: n.top + window.scrollY + e.offsetY * n.height,
			detached: !1,
			hidden: !1
		};
	}
	return {
		x: e.pageX,
		y: e.pageY,
		detached: !t && !!e.selector,
		hidden: !!t
	};
}
function oe(e) {
	let t = M(e), n = !1;
	for (; t;) t.tagName === "DETAILS" && !t.open && (t.open = !0, n = !0), t = t.parentElement;
	return n;
}
// src/mettle-comments/util.js
function se(e = "") {
	let t = 0;
	for (let n of e) t = t * 31 + n.charCodeAt(0) >>> 0;
	return `hsl(${t % 360} 62% 44%)`;
}
function ce(e = "") {
	return e.trim().split(/\s+/).slice(0, 2).map((e) => e[0]).join("").toUpperCase() || "?";
}
function le(e) {
	let t = Math.round((Date.now() - e) / 1e3);
	if (t < 45) return "just now";
	let n = Math.round(t / 60);
	if (n < 60) return `${n}m ago`;
	let r = Math.round(n / 60);
	if (r < 24) return `${r}h ago`;
	let i = Math.round(r / 24);
	return i < 7 ? `${i}d ago` : new Date(e).toLocaleDateString();
}
// src/mettle-comments/MettleComments.jsx
var P = 320, ue = "mettle-comments:open-thread", F = 2e3;
function de() {
	let e = window.location.hash.startsWith("#mc-thread-") ? "" : window.location.hash;
	return window.location.pathname + window.location.search + e;
}
function fe(e) {
	return (e || "").split("#")[0];
}
function pe(e) {
	if (e) try {
		let t = e();
		if (t === void 0) return;
		if (JSON.stringify(t).length > F) {
			console.warn(`Mettle Comments: getState() returned more than ${F} characters; not saved.`);
			return;
		}
		return t;
	} catch (e) {
		console.warn("Mettle Comments: getState() failed", e);
		return;
	}
}
var me = () => new Promise((e) => requestAnimationFrame(() => e())), he = (e) => e.anchor.state !== void 0 && e.anchor.state !== null;
function I(e) {
	let t = ae(e.anchor);
	return t.detached ? {
		...t,
		detached: !1,
		hidden: !0
	} : t;
}
function ge(e) {
	return !!e?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
}
var L = (e) => !!e?.closest?.("[data-mettle-ui]");
function R({ supabaseUrl: d, supabaseKey: m, project: v, page: y, getState: b, restoreState: x, onNavigate: C }) {
	let w = n(() => S(d, m), [d, m]), [T, te] = i(window.location.pathname), E = y ?? T, D = r(b);
	D.current = b;
	let O = v ?? window.location.host, [k, A] = i(null), [re, j] = i(!1), [M, N] = i([]), [P, F] = i(!1), [R, B] = i(null), [V, H] = i(null), [U, W] = i(null), [Ce, we] = i(!1), [Te, Ee] = i(!1), [G, De] = i("page"), [K, q] = i(null), [Oe, ke] = i(!0), [Ae, je] = i(null), [, Me] = i(0), [Ne, Pe] = i([]), Fe = r(!1), J = e((e) => {
		N((t) => {
			let n = t.findIndex((t) => t.id === e.id);
			if (n === -1) return [...t, e];
			let r = t.slice();
			return r[n] = e, r;
		});
	}, []), Y = e((e) => je(e.message || String(e)), []);
	t(() => {
		let e = !0, t = async (t) => {
			if (!t) {
				e && (A(null), j(!0));
				return;
			}
			let n = await w.getProfile(t.id).catch(() => null);
			e && (A((e) => e && e.id === t.id && e.name === (n?.name || e.name) ? e : {
				id: t.id,
				email: t.email,
				name: n?.name || t.email.split("@")[0]
			}), j(!0));
		};
		w.auth.currentUser().then(t);
		let n = w.auth.onChange(t);
		return () => {
			e = !1, n();
		};
	}, [w]), t(() => {
		let e = () => te(window.location.pathname);
		window.addEventListener("popstate", e), window.addEventListener("hashchange", e);
		let t = setInterval(e, 500);
		return () => {
			window.removeEventListener("popstate", e), window.removeEventListener("hashchange", e), clearInterval(t);
		};
	}, []), t(() => {
		let e = window.location.hash.match(/^#mc-thread-([\w-]+)$/);
		if (e) try {
			sessionStorage.setItem(ue, e[1]);
		} catch {}
	}, []);
	let Ie = k?.id;
	t(() => {
		if (!Ie) {
			N([]);
			return;
		}
		let e = !1, t = () => w.list(O).then((t) => !e && N(t)).catch((t) => !e && Y(t));
		t();
		let n = w.subscribe((e) => {
			e.type === "thread" && e.thread.project === O && J(e.thread), e.type === "delete" && N((t) => t.filter((t) => t.id !== e.id)), e.type === "reload" && t();
		}, {
			onOpen: () => {
				ke(!0), t();
			},
			onError: () => ke(!1)
		});
		return () => {
			e = !0, n();
		};
	}, [
		w,
		O,
		J,
		Y,
		Ie
	]);
	let X = e(() => {
		w.listMembers().then(Pe).catch(() => {});
	}, [w]);
	t(() => {
		Ie ? X() : Pe([]);
	}, [Ie, X]);
	let Le = n(() => new Map(Ne.map((e) => [e.id, e])), [Ne]);
	t(() => {
		let e = 0, t = () => {
			cancelAnimationFrame(e), e = requestAnimationFrame(() => Me((e) => e + 1));
		};
		window.addEventListener("resize", t);
		let n = new ResizeObserver(t);
		n.observe(document.body);
		let r = setInterval(t, 1500);
		return () => {
			cancelAnimationFrame(e), window.removeEventListener("resize", t), n.disconnect(), clearInterval(r);
		};
	}, []), t(() => {
		if (!Ae) return;
		let e = setTimeout(() => je(null), 5e3);
		return () => clearTimeout(e);
	}, [Ae]);
	let Re = e((e) => {
		if (k) return e(k);
		q("signin");
	}, [k]), ze = e(() => {
		Re(() => {
			H(null), W(null), F((e) => !e);
		});
	}, [Re]);
	t(() => {
		if (!P) return;
		let e = document.documentElement;
		e.classList.add("mc-placing");
		let t = (t) => {
			let n = t.target;
			if (L(n) || n === document.body || n === e) return B(null);
			let r = n.getBoundingClientRect();
			B({
				x: r.left,
				y: r.top,
				w: r.width,
				h: r.height,
				label: ne(n)
			});
		}, n = (e) => {
			L(e.target) || (e.preventDefault(), e.stopPropagation());
		}, r = (e) => {
			L(e.target) || (e.preventDefault(), e.stopPropagation(), H({ anchor: {
				...ie(e.target, e.clientX, e.clientY),
				url: de(),
				state: pe(D.current)
			} }), F(!1), B(null));
		}, i = (e) => {
			e.key === "Escape" && (e.stopPropagation(), F(!1), B(null));
		}, a = () => B(null);
		return document.addEventListener("mousemove", t, !0), document.addEventListener("mousedown", n, !0), document.addEventListener("pointerdown", n, !0), document.addEventListener("click", r, !0), document.addEventListener("keydown", i, !0), window.addEventListener("scroll", a, !0), () => {
			e.classList.remove("mc-placing"), document.removeEventListener("mousemove", t, !0), document.removeEventListener("mousedown", n, !0), document.removeEventListener("pointerdown", n, !0), document.removeEventListener("click", r, !0), document.removeEventListener("keydown", i, !0), window.removeEventListener("scroll", a, !0);
		};
	}, [P]), t(() => {
		let e = (e) => {
			e.metaKey || e.ctrlKey || e.altKey || ge(e.target) || K || (e.key === "c" || e.key === "C" ? (e.preventDefault(), ze()) : e.key === "Escape" && (W(null), H(null)));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [ze, K]), t(() => {
		if (P || !U && !V) return;
		let e = (e) => {
			L(e.target) || (V ? document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim() || H(null) : W(null));
		};
		return document.addEventListener("pointerdown", e, !0), () => document.removeEventListener("pointerdown", e, !0);
	}, [
		P,
		U,
		V
	]);
	let Z = n(() => [...M].sort((e, t) => e.createdAt - t.createdAt), [M]), Q = n(() => Z.filter((e) => e.page === E), [Z, E]), Be = n(() => {
		let e = /* @__PURE__ */ new Map(), t = /* @__PURE__ */ new Map();
		for (let n of Z) {
			let r = (e.get(n.page) || 0) + 1;
			e.set(n.page, r), t.set(n.id, r);
		}
		return t;
	}, [Z]), Ve = Q.filter((e) => !e.resolved).length, He = Z.filter((e) => !e.resolved).length, Ue = Q.filter((e) => Te || !e.resolved || e.id === U), $ = Q.find((e) => e.id === U) || null, We = async (e, t) => {
		try {
			let n = await w.create({
				project: O,
				page: E,
				anchor: V.anchor,
				body: e,
				mentions: t
			});
			J(n), H(null), W(n.id);
		} catch (e) {
			Y(e);
		}
	}, Ge = (e, t, n) => Re(async () => {
		try {
			J(await w.reply(e, t, n));
		} catch (e) {
			Y(e);
		}
	}), Ke = (e, t) => Re(async (n) => {
		try {
			J(await w.setResolved(e.id, t, n)), t && !Te && W(null);
		} catch (e) {
			Y(e);
		}
	}), qe = async (e) => {
		if (window.confirm("Delete this thread and all its replies?")) try {
			await w.deleteThread(e.id), N((t) => t.filter((t) => t.id !== e.id)), W(null);
		} catch (e) {
			Y(e);
		}
	}, Je = async (e, t) => {
		try {
			J(await w.deleteComment(e.id, t.id));
		} catch (e) {
			Y(e);
		}
	}, Ye = async (e) => {
		if (he(e) && x) try {
			await x(e.anchor.state);
		} catch (e) {
			console.warn("Mettle Comments: restoreState() failed", e);
		}
		oe(e.anchor), await me(), await me(), Me((e) => e + 1);
	}, Xe = (e) => {
		let t = e.anchor.url || e.page;
		try {
			sessionStorage.setItem(ue, e.id);
		} catch {}
		C ? (Fe.current = !1, C(t)) : window.location.assign(t);
	}, Ze = async (e) => {
		H(null);
		let t = fe(e.anchor.url) || e.page;
		if (e.page !== E || e.anchor.url && t !== window.location.pathname + window.location.search) {
			Xe(e);
			return;
		}
		I(e).hidden && await Ye(e), W(e.id);
		let { y: n } = ae(e.anchor);
		window.scrollTo({
			top: Math.max(0, n - window.innerHeight / 3),
			behavior: "smooth"
		});
	};
	t(() => {
		if (Fe.current) return;
		let e = null;
		try {
			e = sessionStorage.getItem(ue);
		} catch {}
		let t = e && Q.find((t) => t.id === e);
		if (t) {
			try {
				sessionStorage.removeItem(ue);
			} catch {}
			Fe.current = !0, setTimeout(() => Ze(t), 300);
		}
	}, [Q]);
	let Qe = async (e) => {
		try {
			await w.saveName(k.id, e), A({
				...k,
				name: e
			}), q(null), X();
		} catch (e) {
			Y(e);
		}
	}, $e = async () => {
		q(null), we(!1), W(null), H(null), F(!1), await w.auth.signOut();
	}, et = document.documentElement.clientWidth - (Ce ? 372 : 0), tt = /* @__PURE__ */ _("div", {
		"data-mettle-ui": !0,
		className: "mc-root",
		children: [
			/* @__PURE__ */ _("div", {
				className: "mc-layer",
				children: [
					Ue.map((e) => {
						let t = I(e);
						if (t.hidden) return null;
						let n = e.comments[0]?.author;
						return /* @__PURE__ */ _("button", {
							className: `mc-pin${e.resolved ? " is-resolved" : ""}${e.id === U ? " is-open" : ""}`,
							style: {
								left: t.x,
								top: t.y,
								"--mc-color": se(n?.id)
							},
							onClick: () => U === e.id ? W(null) : Ze(e),
							title: `#${Be.get(e.id)} · ${n?.name}`,
							children: [/* @__PURE__ */ g("span", { children: e.resolved ? /* @__PURE__ */ g(o, {
								size: 14,
								stroke: 3
							}) : ce(n?.name) }), e.comments.length > 1 && /* @__PURE__ */ g("em", { children: e.comments.length })]
						}, e.id);
					}),
					V && /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("span", {
						className: "mc-pin is-draft",
						style: {
							left: V.anchor.pageX,
							top: V.anchor.pageY,
							"--mc-color": se(k?.id)
						},
						children: /* @__PURE__ */ g("span", { children: /* @__PURE__ */ g(u, {
							size: 14,
							stroke: 3
						}) })
					}), /* @__PURE__ */ _(_e, {
						x: V.anchor.pageX,
						y: V.anchor.pageY,
						docWidth: et,
						children: [/* @__PURE__ */ _("div", {
							className: "mc-pop-head",
							children: [/* @__PURE__ */ _("span", {
								className: "mc-muted",
								children: ["New comment on ", V.anchor.label]
							}), /* @__PURE__ */ g("button", {
								className: "mc-icon",
								onClick: () => H(null),
								"aria-label": "Cancel",
								children: /* @__PURE__ */ g(p, {})
							})]
						}), /* @__PURE__ */ g(ye, {
							autoFocus: !0,
							placeholder: "Leave a comment… Type @ to mention someone",
							submitLabel: "Post",
							onSubmit: We,
							onCancel: () => H(null),
							members: Ne,
							selfId: k?.id,
							onMentionStart: X
						})]
					})] }),
					$ && !V && (() => {
						let e = I($);
						return /* @__PURE__ */ g(_e, {
							x: e.x,
							y: e.y,
							docWidth: et,
							children: /* @__PURE__ */ g(ve, {
								thread: $,
								number: Be.get($.id),
								user: k,
								members: Ne,
								membersById: Le,
								onMentionStart: X,
								hidden: e.hidden,
								onReveal: () => Ye($),
								onClose: () => W(null),
								onReply: (e, t) => Ge($.id, e, t),
								onResolve: (e) => Ke($, e),
								onDeleteThread: () => qe($),
								onDeleteComment: (e) => Je($, e)
							})
						});
					})()
				]
			}),
			P && /* @__PURE__ */ _(h, { children: [R && /* @__PURE__ */ g("div", {
				className: "mc-hover",
				style: {
					left: R.x,
					top: R.y,
					width: R.w,
					height: R.h
				},
				children: /* @__PURE__ */ g("span", { children: R.label })
			}), /* @__PURE__ */ _("div", {
				className: "mc-banner",
				children: [
					"Click anything to comment on it · ",
					/* @__PURE__ */ g("kbd", { children: "Esc" }),
					" to cancel"
				]
			})] }),
			Ce && (() => {
				let e = (G === "all" ? [...Z].sort((e, t) => e.page === t.page ? e.createdAt - t.createdAt : e.page === E ? -1 : t.page === E ? 1 : e.page.localeCompare(t.page)) : Q).filter((e) => Te || !e.resolved), t = (G === "all" ? Z : Q).filter((e) => e.resolved).length, n = null;
				return /* @__PURE__ */ _("aside", {
					className: "mc-panel",
					children: [
						/* @__PURE__ */ _("header", { children: [/* @__PURE__ */ g("strong", { children: "Comments" }), /* @__PURE__ */ g("button", {
							className: "mc-icon",
							onClick: () => we(!1),
							"aria-label": "Close",
							children: /* @__PURE__ */ g(p, {})
						})] }),
						/* @__PURE__ */ _("div", {
							className: "mc-tabs",
							role: "tablist",
							children: [/* @__PURE__ */ _("button", {
								role: "tab",
								"aria-selected": G === "page",
								className: G === "page" ? "is-on" : "",
								onClick: () => De("page"),
								children: ["This page ", /* @__PURE__ */ g("span", { children: Ve })]
							}), /* @__PURE__ */ _("button", {
								role: "tab",
								"aria-selected": G === "all",
								className: G === "all" ? "is-on" : "",
								onClick: () => De("all"),
								children: ["All pages ", /* @__PURE__ */ g("span", { children: He })]
							})]
						}),
						/* @__PURE__ */ _("label", {
							className: "mc-toggle",
							children: [
								/* @__PURE__ */ g("input", {
									type: "checkbox",
									checked: Te,
									onChange: (e) => Ee(e.target.checked)
								}),
								"Show resolved (",
								t,
								")"
							]
						}),
						/* @__PURE__ */ _("ul", { children: [e.map((e) => {
							let t = e.comments[0], r = e.comments[e.comments.length - 1], i = e.page === E && I(e).hidden, a = G === "all" && e.page !== n ? e.page : null;
							return n = e.page, /* @__PURE__ */ _("li", { children: [a && /* @__PURE__ */ _("div", {
								className: "mc-page-heading",
								children: [a, a === E && /* @__PURE__ */ g("span", {
									className: "mc-muted",
									children: " · this page"
								})]
							}), /* @__PURE__ */ _("button", {
								className: e.id === U ? "is-active" : "",
								onClick: () => Ze(e),
								children: [
									/* @__PURE__ */ _("div", {
										className: "mc-row",
										children: [
											/* @__PURE__ */ g(z, { author: t.author }),
											/* @__PURE__ */ g("strong", { children: t.author.name }),
											/* @__PURE__ */ _("span", {
												className: "mc-muted",
												children: [
													"#",
													Be.get(e.id),
													" · ",
													le(r.createdAt)
												]
											}),
											e.resolved && /* @__PURE__ */ g("span", {
												className: "mc-badge",
												children: "Resolved"
											})
										]
									}),
									/* @__PURE__ */ g("p", { children: t.body }),
									/* @__PURE__ */ _("div", {
										className: "mc-meta",
										children: [e.comments.length > 1 && /* @__PURE__ */ _("span", { children: [
											e.comments.length - 1,
											" ",
											e.comments.length === 2 ? "reply" : "replies"
										] }), i && /* @__PURE__ */ _("span", {
											className: "mc-goto",
											children: [/* @__PURE__ */ g(s, { size: 13 }), " Hidden on this view · click to show"]
										})]
									})
								]
							})] }, e.id);
						}), e.length === 0 && /* @__PURE__ */ _("li", {
							className: "mc-empty",
							children: [
								G === "all" ? "No comments in this project yet." : "No comments on this page yet.",
								" Press ",
								/* @__PURE__ */ g("kbd", { children: "C" }),
								" and click anywhere on the page."
							]
						})] })
					]
				});
			})(),
			/* @__PURE__ */ g("div", {
				className: "mc-toolbar",
				children: k ? /* @__PURE__ */ _(h, { children: [
					/* @__PURE__ */ _("button", {
						className: `mc-tool${P ? " is-on" : ""}`,
						onClick: ze,
						title: "Add a comment (C)",
						children: [g(P ? p : c, {}), P ? "Cancel" : "Comment"]
					}),
					/* @__PURE__ */ _("button", {
						className: `mc-tool${Ce ? " is-on" : ""}`,
						onClick: () => we((e) => !e),
						title: "All comments on this page",
						children: [
							/* @__PURE__ */ g(l, {}),
							"Threads ",
							/* @__PURE__ */ g("span", {
								className: "mc-count",
								children: Ve
							})
						]
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-tool mc-tool-icon",
						onClick: () => q("invite"),
						title: "Invite a teammate",
						"aria-label": "Invite a teammate",
						children: /* @__PURE__ */ g(f, {})
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-me",
						onClick: () => q("profile"),
						title: `${k.name} · ${k.email}`,
						children: [/* @__PURE__ */ g(z, { author: k }), !Oe && /* @__PURE__ */ g("i", {
							className: "mc-offline",
							title: "Reconnecting…"
						})]
					})
				] }) : re && /* @__PURE__ */ _("button", {
					className: "mc-tool",
					onClick: () => q("signin"),
					title: "Sign in to see and leave comments",
					children: [/* @__PURE__ */ g(ee, {}), "Sign in to comment"]
				})
			}),
			K === "signin" && /* @__PURE__ */ g(be, {
				onSend: (e) => w.auth.sendLink(e),
				onClose: () => q(null)
			}),
			K === "invite" && k && /* @__PURE__ */ g(xe, {
				onInvite: (e) => w.invite(e),
				onClose: () => q(null)
			}),
			K === "profile" && k && /* @__PURE__ */ g(Se, {
				user: k,
				onSave: Qe,
				onSignOut: $e,
				onClose: () => q(null)
			}),
			Ae && /* @__PURE__ */ g("div", {
				className: "mc-toast",
				role: "alert",
				children: Ae
			})
		]
	});
	return a(tt, document.body);
}
function z({ author: e }) {
	return /* @__PURE__ */ g("span", {
		className: "mc-avatar",
		style: { "--mc-color": se(e?.id) },
		children: ce(e?.name)
	});
}
function _e({ x: e, y: t, docWidth: n, children: r }) {
	let i = window.scrollX + n - 8, a = e + 24;
	return a + P > i && (a = e - 16 - P), a = Math.max(window.scrollX + 8, Math.min(a, i - P)), /* @__PURE__ */ g("div", {
		className: "mc-pop",
		style: {
			left: a,
			top: Math.max(8, t - 20),
			width: P
		},
		children: r
	});
}
function ve({ thread: e, number: n, user: i, members: a, membersById: s, onMentionStart: ee, hidden: c, onReveal: l, onClose: u, onReply: f, onResolve: m, onDeleteThread: v, onDeleteComment: y }) {
	let b = r(null), x = e.comments[0]?.author;
	return t(() => {
		b.current?.scrollTo({ top: b.current.scrollHeight });
	}, [e.comments.length]), /* @__PURE__ */ _(h, { children: [
		/* @__PURE__ */ _("div", {
			className: "mc-pop-head",
			children: [/* @__PURE__ */ _("span", {
				className: "mc-muted",
				children: [
					"#",
					n,
					" · ",
					e.anchor.label
				]
			}), /* @__PURE__ */ _("div", {
				className: "mc-actions",
				children: [
					/* @__PURE__ */ g("button", {
						className: `mc-icon${e.resolved ? " is-on" : ""}`,
						onClick: () => m(!e.resolved),
						title: e.resolved ? "Reopen" : "Resolve",
						children: /* @__PURE__ */ g(o, {})
					}),
					i && (e.createdBy === i.id || !e.createdBy && x?.id === i.id) && /* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: v,
						title: "Delete thread",
						children: /* @__PURE__ */ g(d, {})
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: u,
						"aria-label": "Close",
						children: /* @__PURE__ */ g(p, {})
					})
				]
			})]
		}),
		c && /* @__PURE__ */ _("div", {
			className: "mc-note",
			children: [
				"What this comment is on isn't showing right now: it may be in a closed drawer, another tab or filter, or it may have changed.",
				" ",
				/* @__PURE__ */ g("button", {
					className: "mc-inline-link",
					onClick: l,
					children: "Try to show it"
				})
			]
		}),
		e.resolved && /* @__PURE__ */ _("div", {
			className: "mc-note",
			children: ["Resolved", e.resolvedBy ? ` by ${e.resolvedBy.name}` : ""]
		}),
		/* @__PURE__ */ g("ol", {
			className: "mc-comments",
			ref: b,
			children: e.comments.map((e, t) => /* @__PURE__ */ _("li", { children: [/* @__PURE__ */ _("div", {
				className: "mc-row",
				children: [
					/* @__PURE__ */ g(z, { author: e.author }),
					/* @__PURE__ */ g("strong", { children: e.author.name }),
					/* @__PURE__ */ g("span", {
						className: "mc-muted",
						children: le(e.createdAt)
					}),
					t > 0 && i && e.author.id === i.id && /* @__PURE__ */ g("button", {
						className: "mc-link",
						onClick: () => y(e),
						children: "Delete"
					})
				]
			}), /* @__PURE__ */ g(V, {
				body: e.body,
				mentions: e.mentions,
				membersById: s
			})] }, e.id))
		}),
		/* @__PURE__ */ g(ye, {
			placeholder: "Reply… Type @ to mention someone",
			submitLabel: "Reply",
			onSubmit: f,
			members: a,
			selfId: i?.id,
			onMentionStart: ee
		}, e.id)
	] });
}
var B = (e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function V({ body: e, mentions: t, membersById: n }) {
	let r = (t || []).map((e) => n?.get(e)?.name).filter(Boolean);
	if (r.length === 0) return /* @__PURE__ */ g("p", { children: e });
	let i = RegExp(`(${r.map((e) => `@${B(e)}`).sort((e, t) => t.length - e.length).join("|")})`, "g");
	return /* @__PURE__ */ g("p", { children: e.split(i).map((e, t) => t % 2 ? /* @__PURE__ */ g("span", {
		className: "mc-mention",
		children: e
	}, t) : e) });
}
function ye({ placeholder: e, submitLabel: t, onSubmit: n, onCancel: a, autoFocus: o, members: s = [], selfId: ee, onMentionStart: c }) {
	let [l, u] = i(""), [d, f] = i(!1), [p, m] = i([]), [h, v] = i(null), [y, b] = i(0), x = r(null), S = h ? s.filter((e) => e.id !== ee && e.name.toLowerCase().includes(h.q.toLowerCase())).slice(0, 6) : [], C = (e, t) => {
		let n = e.slice(0, t).match(/(^|\s)@([^\s@]{0,30})$/);
		n ? (h || c?.(), v({
			start: t - n[2].length - 1,
			q: n[2]
		}), b(0)) : h && v(null);
	}, w = (e) => {
		let t = x.current, n = t.selectionStart, r = `@${e.name} `;
		u(l.slice(0, h.start) + r + l.slice(n)), m((t) => t.some((t) => t.id === e.id) ? t : [...t, e]), v(null);
		let i = h.start + r.length;
		requestAnimationFrame(() => {
			t.focus(), t.setSelectionRange(i, i);
		});
	}, T = async () => {
		let e = l.trim();
		if (!e || d) return;
		let t = p.filter((t) => e.includes(`@${t.name}`)).map((e) => e.id);
		f(!0);
		try {
			await n(e, t), u(""), m([]);
		} finally {
			f(!1);
		}
	};
	return /* @__PURE__ */ _("div", {
		className: "mc-composer",
		children: [
			h && /* @__PURE__ */ _("ul", {
				className: "mc-mentions",
				role: "listbox",
				children: [S.map((e, t) => /* @__PURE__ */ g("li", { children: /* @__PURE__ */ _("button", {
					type: "button",
					role: "option",
					"aria-selected": t === y,
					className: t === y ? "is-active" : "",
					onMouseDown: (t) => {
						t.preventDefault(), w(e);
					},
					onMouseEnter: () => b(t),
					children: [/* @__PURE__ */ g(z, { author: e }), e.name]
				}) }, e.id)), S.length === 0 && /* @__PURE__ */ g("li", {
					className: "mc-mentions-empty",
					children: s.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"
				})]
			}),
			/* @__PURE__ */ g("textarea", {
				ref: x,
				autoFocus: o,
				rows: 2,
				value: l,
				maxLength: 5e3,
				placeholder: e,
				onChange: (e) => {
					u(e.target.value), C(e.target.value, e.target.selectionStart);
				},
				onSelect: (e) => C(e.target.value, e.target.selectionStart),
				onBlur: () => v(null),
				onKeyDown: (e) => {
					if (h && S.length > 0) {
						if (e.key === "ArrowDown" || e.key === "ArrowUp") {
							e.preventDefault();
							let t = e.key === "ArrowDown" ? 1 : -1;
							b((e) => (e + t + S.length) % S.length);
							return;
						}
						if (e.key === "Enter" || e.key === "Tab") {
							e.preventDefault(), w(S[y]);
							return;
						}
					}
					h && e.key === "Escape" ? (e.stopPropagation(), v(null)) : e.key === "Enter" && !e.shiftKey ? (e.preventDefault(), T()) : e.key === "Escape" && a && (e.stopPropagation(), a());
				}
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-composer-foot",
				children: [/* @__PURE__ */ g("span", {
					className: "mc-muted",
					children: "@ to mention · Enter to send"
				}), /* @__PURE__ */ g("button", {
					className: "mc-primary",
					disabled: !l.trim() || d,
					onClick: T,
					children: t
				})]
			})
		]
	});
}
var H = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function U({ title: e, children: t, onClose: n, onSubmit: r }) {
	return /* @__PURE__ */ g("div", {
		className: "mc-backdrop",
		onMouseDown: (e) => e.target === e.currentTarget && n(),
		children: /* @__PURE__ */ _("form", {
			className: "mc-dialog",
			onKeyDown: (e) => e.key === "Escape" && n(),
			onSubmit: (e) => {
				e.preventDefault(), r?.();
			},
			children: [/* @__PURE__ */ g("h2", { children: e }), t]
		})
	});
}
function W({ title: e, intro: t, submitLabel: n, sentText: r, action: a, onClose: o }) {
	let [s, ee] = i(""), [c, l] = i({
		busy: !1,
		error: null,
		sent: null
	}), u = s.trim(), d = H.test(u);
	return c.sent ? /* @__PURE__ */ _(U, {
		title: e,
		onClose: o,
		onSubmit: o,
		children: [/* @__PURE__ */ g("p", {
			className: "mc-muted",
			children: c.sent
		}), /* @__PURE__ */ g("div", {
			className: "mc-dialog-foot",
			children: /* @__PURE__ */ g("button", {
				type: "submit",
				className: "mc-primary",
				autoFocus: !0,
				children: "Done"
			})
		})]
	}) : /* @__PURE__ */ _(U, {
		title: e,
		onClose: o,
		onSubmit: async () => {
			if (d && !c.busy) {
				l({
					busy: !0,
					error: null,
					sent: null
				});
				try {
					let e = await a(u);
					l({
						busy: !1,
						error: null,
						sent: r(u, e)
					});
				} catch (e) {
					l({
						busy: !1,
						error: e.message || String(e),
						sent: null
					});
				}
			}
		},
		children: [
			/* @__PURE__ */ g("p", {
				className: "mc-muted",
				children: t
			}),
			/* @__PURE__ */ _("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Email" }),
					/* @__PURE__ */ g("input", {
						autoFocus: !0,
						type: "email",
						value: s,
						maxLength: 200,
						placeholder: "name@example.com",
						onChange: (e) => ee(e.target.value)
					}),
					c.error && /* @__PURE__ */ g("small", {
						className: "mc-error",
						children: c.error
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-dialog-foot",
				children: [/* @__PURE__ */ g("button", {
					type: "button",
					className: "mc-link",
					onClick: o,
					children: "Cancel"
				}), /* @__PURE__ */ g("button", {
					type: "submit",
					className: "mc-primary",
					disabled: !d || c.busy,
					children: c.busy ? "Sending…" : n
				})]
			})
		]
	});
}
function be({ onSend: e, onClose: t }) {
	return /* @__PURE__ */ g(W, {
		title: "Sign in to comment",
		intro: "Enter the email you were invited with. We'll send you a one-time sign-in link.",
		submitLabel: "Send link",
		sentText: (e) => `Check ${e} for a sign-in link. Open it in this browser to start commenting.`,
		action: e,
		onClose: t
	});
}
function xe({ onInvite: e, onClose: t }) {
	return /* @__PURE__ */ g(W, {
		title: "Invite a teammate",
		intro: "They'll get an email with a link to join. Once in, they can comment and be @mentioned.",
		submitLabel: "Send invite",
		sentText: (e, t) => t?.alreadyMember ? `${e} already has access. They can sign in with that email.` : `Invite sent to ${e}.`,
		action: e,
		onClose: t
	});
}
function Se({ user: e, onSave: t, onSignOut: n, onClose: r }) {
	let [a, o] = i(e.name), s = a.trim();
	return /* @__PURE__ */ _(U, {
		title: "Your profile",
		onClose: r,
		onSubmit: () => s && t(s),
		children: [
			/* @__PURE__ */ _("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Name" }),
					/* @__PURE__ */ g("input", {
						autoFocus: !0,
						value: a,
						maxLength: 60,
						placeholder: "Your name",
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ g("small", {
						className: "mc-muted",
						children: "Shown next to your comments and in @mentions."
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Email" }),
					/* @__PURE__ */ g("div", {
						className: "mc-static",
						children: e.email
					}),
					/* @__PURE__ */ g("small", {
						className: "mc-muted",
						children: "@mention emails go here. Teammates can't see it."
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-dialog-foot",
				children: [
					/* @__PURE__ */ g("button", {
						type: "button",
						className: "mc-link mc-signout",
						onClick: n,
						children: "Sign out"
					}),
					/* @__PURE__ */ g("button", {
						type: "button",
						className: "mc-link",
						onClick: r,
						children: "Cancel"
					}),
					/* @__PURE__ */ g("button", {
						type: "submit",
						className: "mc-primary",
						disabled: !s,
						children: "Save"
					})
				]
			})
		]
	});
}
export { R as MettleComments, S as createSupabaseApi };
