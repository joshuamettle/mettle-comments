import { useCallback as e, useEffect as t, useMemo as n, useRef as r, useState as i } from "react";
import { createPortal as a } from "react-dom";
import { IconCheck as o, IconEye as s, IconLogin as c, IconMessagePlus as l, IconMessages as u, IconPlus as d, IconTrash as f, IconUserPlus as p, IconX as m } from "@tabler/icons-react";
import { createClient as h } from "@supabase/supabase-js";
import { Fragment as g, jsx as _, jsxs as v } from "react/jsx-runtime";
// src/mettle-comments/supabaseApi.js
var y = "id, project, origin, page, anchor, resolved, resolved_by, created_by, created_at, comments(id, author_id, author_name, body, mentions, created_at)";
function b(e) {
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
function x({ data: e, error: t }) {
	if (t) throw Error(t.message);
	return e;
}
function S(e) {
	let t = e?.message || "";
	return /signups? not allowed|otp_disabled|user not found/i.test(t) || e?.code === "otp_disabled" ? "That email hasn't been invited yet. Ask a teammate to invite you." : /rate limit|too many/i.test(t) ? "Too many sign-in emails were sent. Please wait a few minutes and try again." : t || "Something went wrong.";
}
function C(e, t) {
	let n = h(e, t);
	async function r(e) {
		let t = x(await n.from("threads").select(y).eq("id", e).maybeSingle());
		return t ? b(t) : null;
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
				if (t) throw Error(S(t));
			},
			async signOut() {
				await n.auth.signOut();
			}
		},
		async getProfile(e) {
			return x(await n.from("profiles").select("id, name").eq("id", e).maybeSingle());
		},
		async saveName(e, t) {
			x(await n.from("profiles").update({ name: t }).eq("id", e));
		},
		async listMembers() {
			return x(await n.from("profiles").select("id, name").order("name"));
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
			return x(await n.from("threads").select(y).eq("project", e).order("created_at")).map(b).filter((e) => e.comments.length > 0);
		},
		async create({ project: e, page: t, anchor: i, body: a, mentions: o = [] }) {
			return r(x(await n.rpc("create_thread", {
				p_project: e,
				p_origin: window.location.origin,
				p_page: t,
				p_anchor: i,
				p_body: a,
				p_mentions: o
			})));
		},
		async reply(e, t, i = []) {
			return x(await n.from("comments").insert({
				thread_id: e,
				body: t,
				mentions: i
			})), r(e);
		},
		async setResolved(e, t, i) {
			return x(await n.from("threads").update({
				resolved: t,
				resolved_by: t && i ? {
					id: i.id,
					name: i.name
				} : null
			}).eq("id", e)), r(e);
		},
		async deleteThread(e) {
			if (!x(await n.from("threads").delete().eq("id", e).select("id")).length) throw Error("Only the person who started a thread can delete it.");
		},
		async deleteComment(e, t) {
			if (!x(await n.from("comments").delete().eq("id", t).select("id")).length) throw Error("You can only delete your own comments.");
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
function w(e) {
	try {
		return document.querySelectorAll(e).length === 1;
	} catch {
		return !1;
	}
}
function T(e) {
	if (!e || e === document.body || e === document.documentElement) return null;
	let t = e.getAttribute("data-comment-id");
	if (t) {
		let e = `[data-comment-id="${CSS.escape(t)}"]`;
		if (w(e)) return e;
	}
	if (e.id && w(`#${CSS.escape(e.id)}`)) return `#${CSS.escape(e.id)}`;
	let n = [], r = e;
	for (; r && r.nodeType === 1 && r !== document.body;) {
		if (r.id && w(`#${CSS.escape(r.id)}`)) return n.unshift(`#${CSS.escape(r.id)}`), n.join(" > ");
		let t = r !== e && r.getAttribute("data-comment-id");
		if (t && w(`[data-comment-id="${CSS.escape(t)}"]`)) return n.unshift(`[data-comment-id="${CSS.escape(t)}"]`), n.join(" > ");
		let i = r.tagName.toLowerCase(), a = r.parentElement;
		if (a) {
			let e = [...a.children].filter((e) => e.tagName === r.tagName);
			e.length > 1 && (i += `:nth-of-type(${e.indexOf(r) + 1})`);
		}
		n.unshift(i), r = a;
	}
	return `body > ${n.join(" > ")}`;
}
function E(e) {
	return (e.innerText || e.textContent || "").replace(/\s+/g, " ").trim();
}
function ee(e) {
	return E(e).slice(0, 80);
}
function te(e) {
	if (!e || e === document.body || e === document.documentElement) return "page";
	let t = e.tagName.toLowerCase(), n = e.querySelector?.("h1, h2, h3, h4, h5, h6"), r = (e.getAttribute("aria-label") || e.alt || n && E(n) || E(e)).replace(/\s+/g, " ").trim();
	return r ? `${t} “${r.length > 32 ? `${r.slice(0, 32)}…` : r}”` : t;
}
function ne(e, t, n) {
	let r = T(e), i = r ? e.getBoundingClientRect() : null;
	return {
		selector: r,
		tag: r ? e.tagName.toLowerCase() : void 0,
		text: r && ee(e) || void 0,
		label: te(e),
		offsetX: i && i.width ? (t - i.left) / i.width : 0,
		offsetY: i && i.height ? (n - i.top) / i.height : 0,
		pageX: t + window.scrollX,
		pageY: n + window.scrollY
	};
}
var D = (e) => e.replace(/\s+/g, "").slice(0, 50), O = (e, t) => {
	let n = D(t);
	return n.length > 0 && D(e.innerText || e.textContent || "") === n;
};
function k(e) {
	if (!e.selector) return null;
	let t = null;
	try {
		t = document.querySelector(e.selector);
	} catch {}
	if (!e.text || t && O(t, e.text)) return t;
	for (let t of document.querySelectorAll(e.tag || "*")) if (!t.closest("[data-mettle-ui]") && O(t, e.text)) return t;
	return null;
}
function A(e) {
	let t = e.getBoundingClientRect();
	return (t.width > 0 || t.height > 0) && e.getClientRects().length > 0;
}
function re(e) {
	let t = k(e);
	if (t && A(t)) {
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
function ie(e) {
	let t = k(e), n = !1;
	for (; t;) t.tagName === "DETAILS" && !t.open && (t.open = !0, n = !0), t = t.parentElement;
	return n;
}
// src/mettle-comments/util.js
function ae(e = "") {
	let t = 0;
	for (let n of e) t = t * 31 + n.charCodeAt(0) >>> 0;
	return `hsl(${t % 360} 62% 44%)`;
}
function oe(e = "") {
	return e.trim().split(/\s+/).slice(0, 2).map((e) => e[0]).join("").toUpperCase() || "?";
}
function se(e) {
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
var j = 320, ce = "mettle-comments:open-thread", le = 2e3;
function ue() {
	let e = window.location.hash.startsWith("#mc-thread-") ? "" : window.location.hash;
	return window.location.pathname + window.location.search + e;
}
function de(e) {
	return (e || "").split("#")[0];
}
function fe(e) {
	if (e) try {
		let t = e();
		if (t === void 0) return;
		if (JSON.stringify(t).length > le) {
			console.warn(`Mettle Comments: getState() returned more than ${le} characters; not saved.`);
			return;
		}
		return t;
	} catch (e) {
		console.warn("Mettle Comments: getState() failed", e);
		return;
	}
}
var pe = () => new Promise((e) => requestAnimationFrame(() => e())), me = (e) => e.anchor.state !== void 0 && e.anchor.state !== null;
function he(e) {
	let t = re(e.anchor);
	return t.detached ? {
		...t,
		detached: !1,
		hidden: !0
	} : t;
}
function ge(e) {
	return !!e?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
}
var _e = (e) => !!e?.closest?.("[data-mettle-ui]");
function ve({ supabaseUrl: f, supabaseKey: h, project: y, page: b, getState: x, restoreState: S, onNavigate: w }) {
	let T = n(() => C(f, h), [f, h]), [E, ee] = i(window.location.pathname), D = b ?? E, O = r(x);
	O.current = x;
	let k = y ?? window.location.host, [A, j] = i(null), [le, ve] = i(!1), [xe, N] = i([]), [P, F] = i(!1), [I, L] = i(null), [R, z] = i(null), [B, V] = i(null), [Ee, De] = i(!1), [H, Oe] = i(!1), [U, ke] = i("page"), [W, G] = i(null), [Ae, je] = i(!0), [K, Me] = i(null), [, Ne] = i(0), [q, Pe] = i([]), Fe = r(!1), J = e((e) => {
		N((t) => {
			let n = t.findIndex((t) => t.id === e.id);
			if (n === -1) return [...t, e];
			let r = t.slice();
			return r[n] = e, r;
		});
	}, []), Y = e((e) => Me(e.message || String(e)), []);
	t(() => {
		let e = !0, t = async (t) => {
			if (!t) {
				e && (j(null), ve(!0));
				return;
			}
			let n = await T.getProfile(t.id).catch(() => null);
			e && (j((e) => e && e.id === t.id && e.name === (n?.name || e.name) ? e : {
				id: t.id,
				email: t.email,
				name: n?.name || t.email.split("@")[0]
			}), ve(!0));
		};
		T.auth.currentUser().then(t);
		let n = T.auth.onChange(t);
		return () => {
			e = !1, n();
		};
	}, [T]), t(() => {
		let e = () => ee(window.location.pathname);
		window.addEventListener("popstate", e), window.addEventListener("hashchange", e);
		let t = setInterval(e, 500);
		return () => {
			window.removeEventListener("popstate", e), window.removeEventListener("hashchange", e), clearInterval(t);
		};
	}, []), t(() => {
		let e = window.location.hash.match(/^#mc-thread-([\w-]+)$/);
		if (e) try {
			sessionStorage.setItem(ce, e[1]);
		} catch {}
	}, []);
	let Ie = A?.id;
	t(() => {
		if (!Ie) {
			N([]);
			return;
		}
		let e = !1, t = () => T.list(k).then((t) => !e && N(t)).catch((t) => !e && Y(t));
		t();
		let n = T.subscribe((e) => {
			e.type === "thread" && e.thread.project === k && J(e.thread), e.type === "delete" && N((t) => t.filter((t) => t.id !== e.id)), e.type === "reload" && t();
		}, {
			onOpen: () => {
				je(!0), t();
			},
			onError: () => je(!1)
		});
		return () => {
			e = !0, n();
		};
	}, [
		T,
		k,
		J,
		Y,
		Ie
	]);
	let X = e(() => {
		T.listMembers().then(Pe).catch(() => {});
	}, [T]);
	t(() => {
		Ie ? X() : Pe([]);
	}, [Ie, X]);
	let Le = n(() => new Map(q.map((e) => [e.id, e])), [q]);
	t(() => {
		let e = 0, t = () => {
			cancelAnimationFrame(e), e = requestAnimationFrame(() => Ne((e) => e + 1));
		};
		window.addEventListener("resize", t);
		let n = new ResizeObserver(t);
		n.observe(document.body);
		let r = setInterval(t, 1500);
		return () => {
			cancelAnimationFrame(e), window.removeEventListener("resize", t), n.disconnect(), clearInterval(r);
		};
	}, []), t(() => {
		if (!K) return;
		let e = setTimeout(() => Me(null), 5e3);
		return () => clearTimeout(e);
	}, [K]);
	let Re = e((e) => {
		if (A) return e(A);
		G("signin");
	}, [A]), ze = e(() => {
		Re(() => {
			z(null), V(null), F((e) => !e);
		});
	}, [Re]);
	t(() => {
		if (!P) return;
		let e = document.documentElement;
		e.classList.add("mc-placing");
		let t = (t) => {
			let n = t.target;
			if (_e(n) || n === document.body || n === e) return L(null);
			let r = n.getBoundingClientRect();
			L({
				x: r.left,
				y: r.top,
				w: r.width,
				h: r.height,
				label: te(n)
			});
		}, n = (e) => {
			_e(e.target) || (e.preventDefault(), e.stopPropagation());
		}, r = (e) => {
			_e(e.target) || (e.preventDefault(), e.stopPropagation(), z({ anchor: {
				...ne(e.target, e.clientX, e.clientY),
				url: ue(),
				state: fe(O.current)
			} }), F(!1), L(null));
		}, i = (e) => {
			e.key === "Escape" && (e.stopPropagation(), F(!1), L(null));
		}, a = () => L(null);
		return document.addEventListener("mousemove", t, !0), document.addEventListener("mousedown", n, !0), document.addEventListener("pointerdown", n, !0), document.addEventListener("click", r, !0), document.addEventListener("keydown", i, !0), window.addEventListener("scroll", a, !0), () => {
			e.classList.remove("mc-placing"), document.removeEventListener("mousemove", t, !0), document.removeEventListener("mousedown", n, !0), document.removeEventListener("pointerdown", n, !0), document.removeEventListener("click", r, !0), document.removeEventListener("keydown", i, !0), window.removeEventListener("scroll", a, !0);
		};
	}, [P]), t(() => {
		let e = (e) => {
			e.metaKey || e.ctrlKey || e.altKey || ge(e.target) || W || (e.key === "c" || e.key === "C" ? (e.preventDefault(), ze()) : e.key === "Escape" && (V(null), z(null)));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [ze, W]), t(() => {
		if (P || !B && !R) return;
		let e = (e) => {
			_e(e.target) || (R ? document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim() || z(null) : V(null));
		};
		return document.addEventListener("pointerdown", e, !0), () => document.removeEventListener("pointerdown", e, !0);
	}, [
		P,
		B,
		R
	]);
	let Z = n(() => [...xe].sort((e, t) => e.createdAt - t.createdAt), [xe]), Q = n(() => Z.filter((e) => e.page === D), [Z, D]), Be = n(() => {
		let e = /* @__PURE__ */ new Map(), t = /* @__PURE__ */ new Map();
		for (let n of Z) {
			let r = (e.get(n.page) || 0) + 1;
			e.set(n.page, r), t.set(n.id, r);
		}
		return t;
	}, [Z]), Ve = Q.filter((e) => !e.resolved).length, He = Z.filter((e) => !e.resolved).length, Ue = Q.filter((e) => H || !e.resolved || e.id === B), $ = Q.find((e) => e.id === B) || null, We = async (e, t) => {
		try {
			let n = await T.create({
				project: k,
				page: D,
				anchor: R.anchor,
				body: e,
				mentions: t
			});
			J(n), z(null), V(n.id);
		} catch (e) {
			Y(e);
		}
	}, Ge = (e, t, n) => Re(async () => {
		try {
			J(await T.reply(e, t, n));
		} catch (e) {
			Y(e);
		}
	}), Ke = (e, t) => Re(async (n) => {
		try {
			J(await T.setResolved(e.id, t, n)), t && !H && V(null);
		} catch (e) {
			Y(e);
		}
	}), qe = async (e) => {
		if (window.confirm("Delete this thread and all its replies?")) try {
			await T.deleteThread(e.id), N((t) => t.filter((t) => t.id !== e.id)), V(null);
		} catch (e) {
			Y(e);
		}
	}, Je = async (e, t) => {
		try {
			J(await T.deleteComment(e.id, t.id));
		} catch (e) {
			Y(e);
		}
	}, Ye = async (e) => {
		if (me(e) && S) try {
			await S(e.anchor.state);
		} catch (e) {
			console.warn("Mettle Comments: restoreState() failed", e);
		}
		ie(e.anchor), await pe(), await pe(), Ne((e) => e + 1);
	}, Xe = (e) => {
		let t = e.anchor.url || e.page;
		try {
			sessionStorage.setItem(ce, e.id);
		} catch {}
		w ? (Fe.current = !1, w(t)) : window.location.assign(t);
	}, Ze = async (e) => {
		z(null);
		let t = de(e.anchor.url) || e.page;
		if (e.page !== D || e.anchor.url && t !== window.location.pathname + window.location.search) {
			Xe(e);
			return;
		}
		he(e).hidden && await Ye(e), V(e.id);
		let { y: n } = re(e.anchor);
		window.scrollTo({
			top: Math.max(0, n - window.innerHeight / 3),
			behavior: "smooth"
		});
	};
	t(() => {
		if (Fe.current) return;
		let e = null;
		try {
			e = sessionStorage.getItem(ce);
		} catch {}
		let t = e && Q.find((t) => t.id === e);
		if (t) {
			try {
				sessionStorage.removeItem(ce);
			} catch {}
			Fe.current = !0, setTimeout(() => Ze(t), 300);
		}
	}, [Q]);
	let Qe = async (e) => {
		try {
			await T.saveName(A.id, e), j({
				...A,
				name: e
			}), G(null), X();
		} catch (e) {
			Y(e);
		}
	}, $e = async () => {
		G(null), De(!1), V(null), z(null), F(!1), await T.auth.signOut();
	}, et = document.documentElement.clientWidth - (Ee ? 372 : 0), tt = /* @__PURE__ */ v("div", {
		"data-mettle-ui": !0,
		className: "mc-root",
		children: [
			/* @__PURE__ */ v("div", {
				className: "mc-layer",
				children: [
					Ue.map((e) => {
						let t = he(e);
						if (t.hidden) return null;
						let n = e.comments[0]?.author;
						return /* @__PURE__ */ v("button", {
							className: `mc-pin${e.resolved ? " is-resolved" : ""}${e.id === B ? " is-open" : ""}`,
							style: {
								left: t.x,
								top: t.y,
								"--mc-color": ae(n?.id)
							},
							onClick: () => B === e.id ? V(null) : Ze(e),
							title: `#${Be.get(e.id)} · ${n?.name}`,
							children: [/* @__PURE__ */ _("span", { children: e.resolved ? /* @__PURE__ */ _(o, {
								size: 14,
								stroke: 3
							}) : oe(n?.name) }), e.comments.length > 1 && /* @__PURE__ */ _("em", { children: e.comments.length })]
						}, e.id);
					}),
					R && /* @__PURE__ */ v(g, { children: [/* @__PURE__ */ _("span", {
						className: "mc-pin is-draft",
						style: {
							left: R.anchor.pageX,
							top: R.anchor.pageY,
							"--mc-color": ae(A?.id)
						},
						children: /* @__PURE__ */ _("span", { children: /* @__PURE__ */ _(d, {
							size: 14,
							stroke: 3
						}) })
					}), /* @__PURE__ */ v(ye, {
						x: R.anchor.pageX,
						y: R.anchor.pageY,
						docWidth: et,
						children: [/* @__PURE__ */ v("div", {
							className: "mc-pop-head",
							children: [/* @__PURE__ */ v("span", {
								className: "mc-muted",
								children: ["New comment on ", R.anchor.label]
							}), /* @__PURE__ */ _("button", {
								className: "mc-icon",
								onClick: () => z(null),
								"aria-label": "Cancel",
								children: /* @__PURE__ */ _(m, {})
							})]
						}), /* @__PURE__ */ _(Se, {
							autoFocus: !0,
							placeholder: "Leave a comment… Type @ to mention someone",
							submitLabel: "Post",
							onSubmit: We,
							onCancel: () => z(null),
							members: q,
							selfId: A?.id,
							onMentionStart: X
						})]
					})] }),
					$ && !R && (() => {
						let e = he($);
						return /* @__PURE__ */ _(ye, {
							x: e.x,
							y: e.y,
							docWidth: et,
							children: /* @__PURE__ */ _(be, {
								thread: $,
								number: Be.get($.id),
								user: A,
								members: q,
								membersById: Le,
								onMentionStart: X,
								hidden: e.hidden,
								onReveal: () => Ye($),
								onClose: () => V(null),
								onReply: (e, t) => Ge($.id, e, t),
								onResolve: (e) => Ke($, e),
								onDeleteThread: () => qe($),
								onDeleteComment: (e) => Je($, e)
							})
						});
					})()
				]
			}),
			P && /* @__PURE__ */ v(g, { children: [I && /* @__PURE__ */ _("div", {
				className: "mc-hover",
				style: {
					left: I.x,
					top: I.y,
					width: I.w,
					height: I.h
				},
				children: /* @__PURE__ */ _("span", { children: I.label })
			}), /* @__PURE__ */ v("div", {
				className: "mc-banner",
				children: [
					"Click anything to comment on it · ",
					/* @__PURE__ */ _("kbd", { children: "Esc" }),
					" to cancel"
				]
			})] }),
			Ee && (() => {
				let e = (U === "all" ? [...Z].sort((e, t) => e.page === t.page ? e.createdAt - t.createdAt : e.page === D ? -1 : t.page === D ? 1 : e.page.localeCompare(t.page)) : Q).filter((e) => H || !e.resolved), t = (U === "all" ? Z : Q).filter((e) => e.resolved).length, n = null;
				return /* @__PURE__ */ v("aside", {
					className: "mc-panel",
					children: [
						/* @__PURE__ */ v("header", { children: [/* @__PURE__ */ _("strong", { children: "Comments" }), /* @__PURE__ */ _("button", {
							className: "mc-icon",
							onClick: () => De(!1),
							"aria-label": "Close",
							children: /* @__PURE__ */ _(m, {})
						})] }),
						/* @__PURE__ */ v("div", {
							className: "mc-tabs",
							role: "tablist",
							children: [/* @__PURE__ */ v("button", {
								role: "tab",
								"aria-selected": U === "page",
								className: U === "page" ? "is-on" : "",
								onClick: () => ke("page"),
								children: ["This page ", /* @__PURE__ */ _("span", { children: Ve })]
							}), /* @__PURE__ */ v("button", {
								role: "tab",
								"aria-selected": U === "all",
								className: U === "all" ? "is-on" : "",
								onClick: () => ke("all"),
								children: ["All pages ", /* @__PURE__ */ _("span", { children: He })]
							})]
						}),
						/* @__PURE__ */ v("label", {
							className: "mc-toggle",
							children: [
								/* @__PURE__ */ _("input", {
									type: "checkbox",
									checked: H,
									onChange: (e) => Oe(e.target.checked)
								}),
								"Show resolved (",
								t,
								")"
							]
						}),
						/* @__PURE__ */ v("ul", { children: [e.map((e) => {
							let t = e.comments[0], r = e.comments[e.comments.length - 1], i = e.page === D && he(e).hidden, a = U === "all" && e.page !== n ? e.page : null;
							return n = e.page, /* @__PURE__ */ v("li", { children: [a && /* @__PURE__ */ v("div", {
								className: "mc-page-heading",
								children: [a, a === D && /* @__PURE__ */ _("span", {
									className: "mc-muted",
									children: " · this page"
								})]
							}), /* @__PURE__ */ v("button", {
								className: e.id === B ? "is-active" : "",
								onClick: () => Ze(e),
								children: [
									/* @__PURE__ */ v("div", {
										className: "mc-row",
										children: [
											/* @__PURE__ */ _(M, { author: t.author }),
											/* @__PURE__ */ _("strong", { children: t.author.name }),
											/* @__PURE__ */ v("span", {
												className: "mc-muted",
												children: [
													"#",
													Be.get(e.id),
													" · ",
													se(r.createdAt)
												]
											}),
											e.resolved && /* @__PURE__ */ _("span", {
												className: "mc-badge",
												children: "Resolved"
											})
										]
									}),
									/* @__PURE__ */ _("p", { children: t.body }),
									/* @__PURE__ */ v("div", {
										className: "mc-meta",
										children: [e.comments.length > 1 && /* @__PURE__ */ v("span", { children: [
											e.comments.length - 1,
											" ",
											e.comments.length === 2 ? "reply" : "replies"
										] }), i && /* @__PURE__ */ v("span", {
											className: "mc-goto",
											children: [/* @__PURE__ */ _(s, { size: 13 }), " Hidden on this view · click to show"]
										})]
									})
								]
							})] }, e.id);
						}), e.length === 0 && /* @__PURE__ */ v("li", {
							className: "mc-empty",
							children: [
								U === "all" ? "No comments in this project yet." : "No comments on this page yet.",
								" Press ",
								/* @__PURE__ */ _("kbd", { children: "C" }),
								" and click anywhere on the page."
							]
						})] })
					]
				});
			})(),
			/* @__PURE__ */ _("div", {
				className: "mc-toolbar",
				children: A ? /* @__PURE__ */ v(g, { children: [
					/* @__PURE__ */ v("button", {
						className: `mc-tool${P ? " is-on" : ""}`,
						onClick: ze,
						title: "Add a comment (C)",
						children: [_(P ? m : l, {}), P ? "Cancel" : "Comment"]
					}),
					/* @__PURE__ */ v("button", {
						className: `mc-tool${Ee ? " is-on" : ""}`,
						onClick: () => De((e) => !e),
						title: "All comments on this page",
						children: [
							/* @__PURE__ */ _(u, {}),
							"Threads ",
							/* @__PURE__ */ _("span", {
								className: "mc-count",
								children: Ve
							})
						]
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-tool mc-tool-icon",
						onClick: () => G("invite"),
						title: "Invite a teammate",
						"aria-label": "Invite a teammate",
						children: /* @__PURE__ */ _(p, {})
					}),
					/* @__PURE__ */ v("button", {
						className: "mc-me",
						onClick: () => G("profile"),
						title: `${A.name} · ${A.email}`,
						children: [/* @__PURE__ */ _(M, { author: A }), !Ae && /* @__PURE__ */ _("i", {
							className: "mc-offline",
							title: "Reconnecting…"
						})]
					})
				] }) : le && /* @__PURE__ */ v("button", {
					className: "mc-tool",
					onClick: () => G("signin"),
					title: "Sign in to see and leave comments",
					children: [/* @__PURE__ */ _(c, {}), "Sign in to comment"]
				})
			}),
			W === "signin" && /* @__PURE__ */ _(Ce, {
				onSend: (e) => T.auth.sendLink(e),
				onClose: () => G(null)
			}),
			W === "invite" && A && /* @__PURE__ */ _(we, {
				onInvite: (e) => T.invite(e),
				onClose: () => G(null)
			}),
			W === "profile" && A && /* @__PURE__ */ _(Te, {
				user: A,
				onSave: Qe,
				onSignOut: $e,
				onClose: () => G(null)
			}),
			K && /* @__PURE__ */ _("div", {
				className: "mc-toast",
				role: "alert",
				children: K
			})
		]
	});
	return a(tt, document.body);
}
function M({ author: e }) {
	return /* @__PURE__ */ _("span", {
		className: "mc-avatar",
		style: { "--mc-color": ae(e?.id) },
		children: oe(e?.name)
	});
}
function ye({ x: e, y: t, docWidth: n, children: r }) {
	let i = window.scrollX + n - 8, a = e + 24;
	return a + j > i && (a = e - 16 - j), a = Math.max(window.scrollX + 8, Math.min(a, i - j)), /* @__PURE__ */ _("div", {
		className: "mc-pop",
		style: {
			left: a,
			top: Math.max(8, t - 20),
			width: j
		},
		children: r
	});
}
function be({ thread: e, number: n, user: i, members: a, membersById: s, onMentionStart: c, hidden: l, onReveal: u, onClose: d, onReply: p, onResolve: h, onDeleteThread: y, onDeleteComment: b }) {
	let x = r(null), S = e.comments[0]?.author;
	return t(() => {
		x.current?.scrollTo({ top: x.current.scrollHeight });
	}, [e.comments.length]), /* @__PURE__ */ v(g, { children: [
		/* @__PURE__ */ v("div", {
			className: "mc-pop-head",
			children: [/* @__PURE__ */ v("span", {
				className: "mc-muted",
				children: [
					"#",
					n,
					" · ",
					e.anchor.label
				]
			}), /* @__PURE__ */ v("div", {
				className: "mc-actions",
				children: [
					/* @__PURE__ */ _("button", {
						className: `mc-icon${e.resolved ? " is-on" : ""}`,
						onClick: () => h(!e.resolved),
						title: e.resolved ? "Reopen" : "Resolve",
						children: /* @__PURE__ */ _(o, {})
					}),
					i && (e.createdBy === i.id || !e.createdBy && S?.id === i.id) && /* @__PURE__ */ _("button", {
						className: "mc-icon",
						onClick: y,
						title: "Delete thread",
						children: /* @__PURE__ */ _(f, {})
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-icon",
						onClick: d,
						"aria-label": "Close",
						children: /* @__PURE__ */ _(m, {})
					})
				]
			})]
		}),
		l && /* @__PURE__ */ v("div", {
			className: "mc-note",
			children: [
				"What this comment is on isn't showing right now: it may be in a closed drawer, another tab or filter, or it may have changed.",
				" ",
				/* @__PURE__ */ _("button", {
					className: "mc-inline-link",
					onClick: u,
					children: "Try to show it"
				})
			]
		}),
		e.resolved && /* @__PURE__ */ v("div", {
			className: "mc-note",
			children: ["Resolved", e.resolvedBy ? ` by ${e.resolvedBy.name}` : ""]
		}),
		/* @__PURE__ */ _("ol", {
			className: "mc-comments",
			ref: x,
			children: e.comments.map((e, t) => /* @__PURE__ */ v("li", { children: [/* @__PURE__ */ v("div", {
				className: "mc-row",
				children: [
					/* @__PURE__ */ _(M, { author: e.author }),
					/* @__PURE__ */ _("strong", { children: e.author.name }),
					/* @__PURE__ */ _("span", {
						className: "mc-muted",
						children: se(e.createdAt)
					}),
					t > 0 && i && e.author.id === i.id && /* @__PURE__ */ _("button", {
						className: "mc-link",
						onClick: () => b(e),
						children: "Delete"
					})
				]
			}), /* @__PURE__ */ _(N, {
				body: e.body,
				mentions: e.mentions,
				membersById: s
			})] }, e.id))
		}),
		/* @__PURE__ */ _(Se, {
			placeholder: "Reply… Type @ to mention someone",
			submitLabel: "Reply",
			onSubmit: p,
			members: a,
			selfId: i?.id,
			onMentionStart: c
		}, e.id)
	] });
}
var xe = (e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function N({ body: e, mentions: t, membersById: n }) {
	let r = (t || []).map((e) => n?.get(e)?.name).filter(Boolean);
	if (r.length === 0) return /* @__PURE__ */ _("p", { children: e });
	let i = RegExp(`(${r.map((e) => `@${xe(e)}`).sort((e, t) => t.length - e.length).join("|")})`, "g");
	return /* @__PURE__ */ _("p", { children: e.split(i).map((e, t) => t % 2 ? /* @__PURE__ */ _("span", {
		className: "mc-mention",
		children: e
	}, t) : e) });
}
function Se({ placeholder: e, submitLabel: t, onSubmit: n, onCancel: a, autoFocus: o, members: s = [], selfId: c, onMentionStart: l }) {
	let [u, d] = i(""), [f, p] = i(!1), [m, h] = i([]), [g, y] = i(null), [b, x] = i(0), S = r(null), C = g ? s.filter((e) => e.id !== c && e.name.toLowerCase().includes(g.q.toLowerCase())).slice(0, 6) : [], w = (e, t) => {
		let n = e.slice(0, t).match(/(^|\s)@([^\s@]{0,30})$/);
		n ? (g || l?.(), y({
			start: t - n[2].length - 1,
			q: n[2]
		}), x(0)) : g && y(null);
	}, T = (e) => {
		let t = S.current, n = t.selectionStart, r = `@${e.name} `;
		d(u.slice(0, g.start) + r + u.slice(n)), h((t) => t.some((t) => t.id === e.id) ? t : [...t, e]), y(null);
		let i = g.start + r.length;
		requestAnimationFrame(() => {
			t.focus(), t.setSelectionRange(i, i);
		});
	}, E = async () => {
		let e = u.trim();
		if (!e || f) return;
		let t = m.filter((t) => e.includes(`@${t.name}`)).map((e) => e.id);
		p(!0);
		try {
			await n(e, t), d(""), h([]);
		} finally {
			p(!1);
		}
	};
	return /* @__PURE__ */ v("div", {
		className: "mc-composer",
		children: [
			g && /* @__PURE__ */ v("ul", {
				className: "mc-mentions",
				role: "listbox",
				children: [C.map((e, t) => /* @__PURE__ */ _("li", { children: /* @__PURE__ */ v("button", {
					type: "button",
					role: "option",
					"aria-selected": t === b,
					className: t === b ? "is-active" : "",
					onMouseDown: (t) => {
						t.preventDefault(), T(e);
					},
					onMouseEnter: () => x(t),
					children: [/* @__PURE__ */ _(M, { author: e }), e.name]
				}) }, e.id)), C.length === 0 && /* @__PURE__ */ _("li", {
					className: "mc-mentions-empty",
					children: s.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"
				})]
			}),
			/* @__PURE__ */ _("textarea", {
				ref: S,
				autoFocus: o,
				rows: 2,
				value: u,
				maxLength: 5e3,
				placeholder: e,
				onChange: (e) => {
					d(e.target.value), w(e.target.value, e.target.selectionStart);
				},
				onSelect: (e) => w(e.target.value, e.target.selectionStart),
				onBlur: () => y(null),
				onKeyDown: (e) => {
					if (g && C.length > 0) {
						if (e.key === "ArrowDown" || e.key === "ArrowUp") {
							e.preventDefault();
							let t = e.key === "ArrowDown" ? 1 : -1;
							x((e) => (e + t + C.length) % C.length);
							return;
						}
						if (e.key === "Enter" || e.key === "Tab") {
							e.preventDefault(), T(C[b]);
							return;
						}
					}
					g && e.key === "Escape" ? (e.stopPropagation(), y(null)) : e.key === "Enter" && !e.shiftKey ? (e.preventDefault(), E()) : e.key === "Escape" && a && (e.stopPropagation(), a());
				}
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-composer-foot",
				children: [/* @__PURE__ */ _("span", {
					className: "mc-muted",
					children: "@ to mention · Enter to send"
				}), /* @__PURE__ */ _("button", {
					className: "mc-primary",
					disabled: !u.trim() || f,
					onClick: E,
					children: t
				})]
			})
		]
	});
}
var P = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function F({ title: e, children: t, onClose: n, onSubmit: r }) {
	return /* @__PURE__ */ _("div", {
		className: "mc-backdrop",
		onMouseDown: (e) => e.target === e.currentTarget && n(),
		children: /* @__PURE__ */ v("form", {
			className: "mc-dialog",
			onKeyDown: (e) => e.key === "Escape" && n(),
			onSubmit: (e) => {
				e.preventDefault(), r?.();
			},
			children: [/* @__PURE__ */ _("h2", { children: e }), t]
		})
	});
}
function I({ title: e, intro: t, submitLabel: n, sentText: r, action: a, onClose: o }) {
	let [s, c] = i(""), [l, u] = i({
		busy: !1,
		error: null,
		sent: null
	}), d = s.trim(), f = P.test(d);
	return l.sent ? /* @__PURE__ */ v(F, {
		title: e,
		onClose: o,
		onSubmit: o,
		children: [/* @__PURE__ */ _("p", {
			className: "mc-muted",
			children: l.sent
		}), /* @__PURE__ */ _("div", {
			className: "mc-dialog-foot",
			children: /* @__PURE__ */ _("button", {
				type: "submit",
				className: "mc-primary",
				autoFocus: !0,
				children: "Done"
			})
		})]
	}) : /* @__PURE__ */ v(F, {
		title: e,
		onClose: o,
		onSubmit: async () => {
			if (f && !l.busy) {
				u({
					busy: !0,
					error: null,
					sent: null
				});
				try {
					let e = await a(d);
					u({
						busy: !1,
						error: null,
						sent: r(d, e)
					});
				} catch (e) {
					u({
						busy: !1,
						error: e.message || String(e),
						sent: null
					});
				}
			}
		},
		children: [
			/* @__PURE__ */ _("p", {
				className: "mc-muted",
				children: t
			}),
			/* @__PURE__ */ v("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Email" }),
					/* @__PURE__ */ _("input", {
						autoFocus: !0,
						type: "email",
						value: s,
						maxLength: 200,
						placeholder: "name@example.com",
						onChange: (e) => c(e.target.value)
					}),
					l.error && /* @__PURE__ */ _("small", {
						className: "mc-error",
						children: l.error
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-dialog-foot",
				children: [/* @__PURE__ */ _("button", {
					type: "button",
					className: "mc-link",
					onClick: o,
					children: "Cancel"
				}), /* @__PURE__ */ _("button", {
					type: "submit",
					className: "mc-primary",
					disabled: !f || l.busy,
					children: l.busy ? "Sending…" : n
				})]
			})
		]
	});
}
function Ce({ onSend: e, onClose: t }) {
	return /* @__PURE__ */ _(I, {
		title: "Sign in to comment",
		intro: "Enter the email you were invited with. We'll send you a one-time sign-in link.",
		submitLabel: "Send link",
		sentText: (e) => `Check ${e} for a sign-in link. Open it in this browser to start commenting.`,
		action: e,
		onClose: t
	});
}
function we({ onInvite: e, onClose: t }) {
	return /* @__PURE__ */ _(I, {
		title: "Invite a teammate",
		intro: "They'll get an email with a link to join. Once in, they can comment and be @mentioned.",
		submitLabel: "Send invite",
		sentText: (e, t) => t?.alreadyMember ? `${e} already has access. They can sign in with that email.` : `Invite sent to ${e}.`,
		action: e,
		onClose: t
	});
}
function Te({ user: e, onSave: t, onSignOut: n, onClose: r }) {
	let [a, o] = i(e.name), s = a.trim();
	return /* @__PURE__ */ v(F, {
		title: "Your profile",
		onClose: r,
		onSubmit: () => s && t(s),
		children: [
			/* @__PURE__ */ v("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Name" }),
					/* @__PURE__ */ _("input", {
						autoFocus: !0,
						value: a,
						maxLength: 60,
						placeholder: "Your name",
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ _("small", {
						className: "mc-muted",
						children: "Shown next to your comments and in @mentions."
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Email" }),
					/* @__PURE__ */ _("div", {
						className: "mc-static",
						children: e.email
					}),
					/* @__PURE__ */ _("small", {
						className: "mc-muted",
						children: "@mention emails go here. Teammates can't see it."
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-dialog-foot",
				children: [
					/* @__PURE__ */ _("button", {
						type: "button",
						className: "mc-link mc-signout",
						onClick: n,
						children: "Sign out"
					}),
					/* @__PURE__ */ _("button", {
						type: "button",
						className: "mc-link",
						onClick: r,
						children: "Cancel"
					}),
					/* @__PURE__ */ _("button", {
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
export { ve as MettleComments, C as createSupabaseApi };
