import { useCallback as e, useEffect as t, useMemo as n, useRef as r, useState as i } from "react";
import { createPortal as a } from "react-dom";
import { IconCheck as o, IconEye as s, IconLogin as c, IconMessagePlus as l, IconMessages as u, IconPlus as d, IconTrash as f, IconUserPlus as ee, IconX as p } from "@tabler/icons-react";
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
		async listReads() {
			let { data: e, error: t } = await n.from("thread_reads").select("thread_id, read_at");
			return t ? null : new Map(e.map((e) => [e.thread_id, Date.parse(e.read_at)]));
		},
		async markRead(e) {
			let { data: t, error: r } = await n.rpc("mark_thread_read", { p_thread: e });
			return r ? null : Date.parse(t);
		},
		presence(e, t, r) {
			let i = n.channel(`presence:${e}`, { config: { presence: { key: t.id } } }), a = {
				id: t.id,
				name: t.name,
				origin: t.origin,
				page: t.page
			};
			return i.on("presence", { event: "sync" }, () => {
				r(Object.entries(i.presenceState()).map(([e, t]) => ({
					id: e,
					name: t[t.length - 1]?.name,
					places: t.map((e) => ({
						origin: e.origin,
						page: e.page
					}))
				})));
			}).subscribe((e) => {
				e === "SUBSCRIBED" && i.track(a);
			}), {
				update(e) {
					a = {
						...a,
						...e
					}, i.track(a);
				},
				leave() {
					n.removeChannel(i);
				}
			};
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
function re(e) {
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
function ie(e, t) {
	if (!t.context) return !0;
	for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (n.tagName.toLowerCase() === t.contextTag && O(n, t.context)) return !0;
	return !1;
}
function A(e) {
	return [...document.querySelectorAll(e.tag || "*")].filter((t) => k(t) && O(t, e.text) && ie(t, e));
}
function ae(e, t, n) {
	let r = w(e), i = r ? e.getBoundingClientRect() : null, a = r ? {
		tag: e.tagName.toLowerCase(),
		text: te(e) || void 0,
		...re(e)
	} : {}, o = a.text ? Math.max(0, A(a).indexOf(e)) : void 0;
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
function oe(e) {
	if (!e.selector) return null;
	let t = null;
	try {
		t = document.querySelector(e.selector);
	} catch {}
	if (!e.text || t && O(t, e.text) && ie(t, e)) return t;
	let n = A(e);
	return e.context ? n[0] ?? null : n[e.nth ?? 0] ?? null;
}
function j(e) {
	let t = e.getBoundingClientRect();
	return (t.width > 0 || t.height > 0) && e.getClientRects().length > 0;
}
function se(e) {
	let t = oe(e);
	if (t && j(t)) {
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
function ce(e) {
	let t = oe(e), n = !1;
	for (; t;) t.tagName === "DETAILS" && !t.open && (t.open = !0, n = !0), t = t.parentElement;
	return n;
}
// src/mettle-comments/util.js
function le(e = "") {
	let t = 0;
	for (let n of e) t = t * 31 + n.charCodeAt(0) >>> 0;
	return `hsl(${t % 360} 62% 44%)`;
}
function ue(e = "") {
	return e.trim().split(/\s+/).slice(0, 2).map((e) => e[0]).join("").toUpperCase() || "?";
}
function de(e) {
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
var M = 320, fe = "mettle-comments:open-thread", N = 2e3;
function pe() {
	let e = window.location.hash.startsWith("#mc-thread-") ? "" : window.location.hash;
	return window.location.pathname + window.location.search + e;
}
function me(e) {
	return (e || "").split("#")[0];
}
function he(e) {
	if (e) try {
		let t = e();
		if (t === void 0) return;
		if (JSON.stringify(t).length > N) {
			console.warn(`Mettle Comments: getState() returned more than ${N} characters; not saved.`);
			return;
		}
		return t;
	} catch (e) {
		console.warn("Mettle Comments: getState() failed", e);
		return;
	}
}
var ge = () => new Promise((e) => requestAnimationFrame(() => e())), _e = (e) => e.anchor.state !== void 0 && e.anchor.state !== null;
function P(e) {
	let t = se(e.anchor);
	return t.detached ? {
		...t,
		detached: !1,
		hidden: !0
	} : t;
}
function ve(e) {
	return !!e?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
}
var ye = (e) => !!e?.closest?.("[data-mettle-ui]");
function F({ supabaseUrl: f, supabaseKey: m, project: v, page: y, getState: b, restoreState: x, onNavigate: C }) {
	let w = n(() => S(f, m), [f, m]), [T, te] = i(window.location.pathname), E = y ?? T, D = r(b);
	D.current = b;
	let O = v ?? window.location.host, [k, re] = i(null), [ie, A] = i(!1), [oe, j] = i([]), [M, N] = i(!1), [F, L] = i(null), [R, z] = i(null), [B, V] = i(null), [Ee, De] = i(!1), [Oe, ke] = i(!1), [H, Ae] = i("page"), [U, W] = i(null), [je, Me] = i(!0), [Ne, Pe] = i(null), [, Fe] = i(0), [Ie, Le] = i([]), [Re, ze] = i([]), [G, Be] = i([]), [Ve, He] = i(null), [Ue, We] = i(null), Ge = r(null), Ke = r(!1), K = e((e) => {
		j((t) => {
			let n = t.findIndex((t) => t.id === e.id);
			if (n === -1) return [...t, e];
			let r = t.slice();
			return r[n] = e, r;
		});
	}, []), q = e((e) => Pe(e.message || String(e)), []);
	t(() => {
		let e = !0, t = async (t) => {
			if (!t) {
				e && (re(null), A(!0));
				return;
			}
			let n = await w.getProfile(t.id).catch(() => null);
			e && (re((e) => e && e.id === t.id && e.name === (n?.name || e.name) ? e : {
				id: t.id,
				email: t.email,
				name: n?.name || t.email.split("@")[0]
			}), A(!0));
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
			sessionStorage.setItem(fe, e[1]);
		} catch {}
	}, []);
	let J = k?.id;
	t(() => {
		if (!J) {
			j([]);
			return;
		}
		let e = !1, t = () => w.list(O).then((t) => !e && j(t)).catch((t) => !e && q(t));
		t();
		let n = w.subscribe((e) => {
			e.type === "thread" && e.thread.project === O && K(e.thread), e.type === "delete" && j((t) => t.filter((t) => t.id !== e.id)), e.type === "reload" && t();
		}, {
			onOpen: () => {
				Me(!0), t();
			},
			onError: () => Me(!1)
		});
		return () => {
			e = !0, n();
		};
	}, [
		w,
		O,
		K,
		q,
		J
	]);
	let qe = k?.name;
	t(() => {
		if (!J) {
			Be([]);
			return;
		}
		let e = w.presence(O, {
			id: J,
			name: qe,
			origin: window.location.origin,
			page: E
		}, (e) => {
			ze(e);
		});
		return Ge.current = e, () => {
			e.leave(), Ge.current = null;
		};
	}, [
		w,
		O,
		J
	]), t(() => {
		Ge.current?.update({
			page: E,
			name: qe
		});
	}, [E, qe]), t(() => {
		let e = window.location.origin;
		Be(Re.filter((e) => e.id !== J).map((t) => {
			let n = t.places.filter((t) => t.origin === e);
			if (!n.length) return null;
			let r = n.find((e) => e.page === E) || n[n.length - 1];
			return {
				id: t.id,
				name: t.name,
				page: r.page,
				samePage: r.page === E
			};
		}).filter(Boolean).sort((e, t) => Number(t.samePage) - Number(e.samePage)));
	}, [
		Re,
		J,
		E
	]);
	let Y = e(() => {
		w.listMembers().then(Le).catch(() => {});
	}, [w]);
	t(() => {
		J ? Y() : Le([]);
	}, [J, Y]);
	let Je = n(() => new Map(Ie.map((e) => [e.id, e])), [Ie]);
	t(() => {
		let e = 0, t = () => {
			cancelAnimationFrame(e), e = requestAnimationFrame(() => Fe((e) => e + 1));
		};
		window.addEventListener("resize", t);
		let n = new ResizeObserver(t);
		n.observe(document.body);
		let r = setInterval(t, 1500);
		return () => {
			cancelAnimationFrame(e), window.removeEventListener("resize", t), n.disconnect(), clearInterval(r);
		};
	}, []), t(() => {
		if (!Ne) return;
		let e = setTimeout(() => Pe(null), 5e3);
		return () => clearTimeout(e);
	}, [Ne]);
	let Ye = e((e) => {
		if (k) return e(k);
		W("signin");
	}, [k]), Xe = e(() => {
		Ye(() => {
			z(null), V(null), N((e) => !e);
		});
	}, [Ye]);
	t(() => {
		if (!M) return;
		let e = document.documentElement;
		e.classList.add("mc-placing");
		let t = (t) => {
			let n = t.target;
			if (ye(n) || n === document.body || n === e) return L(null);
			let r = n.getBoundingClientRect();
			L({
				x: r.left,
				y: r.top,
				w: r.width,
				h: r.height,
				label: ne(n)
			});
		}, n = (e) => {
			ye(e.target) || (e.preventDefault(), e.stopPropagation());
		}, r = (e) => {
			ye(e.target) || (e.preventDefault(), e.stopPropagation(), z({ anchor: {
				...ae(e.target, e.clientX, e.clientY),
				url: pe(),
				state: he(D.current)
			} }), N(!1), L(null));
		}, i = (e) => {
			e.key === "Escape" && (e.stopPropagation(), N(!1), L(null));
		}, a = () => L(null);
		return document.addEventListener("mousemove", t, !0), document.addEventListener("mousedown", n, !0), document.addEventListener("pointerdown", n, !0), document.addEventListener("click", r, !0), document.addEventListener("keydown", i, !0), window.addEventListener("scroll", a, !0), () => {
			e.classList.remove("mc-placing"), document.removeEventListener("mousemove", t, !0), document.removeEventListener("mousedown", n, !0), document.removeEventListener("pointerdown", n, !0), document.removeEventListener("click", r, !0), document.removeEventListener("keydown", i, !0), window.removeEventListener("scroll", a, !0);
		};
	}, [M]), t(() => {
		let e = (e) => {
			e.metaKey || e.ctrlKey || e.altKey || ve(e.target) || U || (e.key === "c" || e.key === "C" ? (e.preventDefault(), Xe()) : e.key === "Escape" && (V(null), z(null)));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [Xe, U]), t(() => {
		if (M || !B && !R) return;
		let e = (e) => {
			ye(e.target) || (R ? document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim() || z(null) : V(null));
		};
		return document.addEventListener("pointerdown", e, !0), () => document.removeEventListener("pointerdown", e, !0);
	}, [
		M,
		B,
		R
	]);
	let X = n(() => [...oe].sort((e, t) => e.createdAt - t.createdAt), [oe]), Z = n(() => X.filter((e) => e.page === E), [X, E]), Ze = n(() => {
		let e = /* @__PURE__ */ new Map(), t = /* @__PURE__ */ new Map();
		for (let n of X) {
			let r = (e.get(n.page) || 0) + 1;
			e.set(n.page, r), t.set(n.id, r);
		}
		return t;
	}, [X]), Qe = Z.filter((e) => !e.resolved).length, $e = X.filter((e) => !e.resolved).length, et = Z.filter((e) => Oe || !e.resolved || e.id === B), Q = Z.find((e) => e.id === B) || null, $ = (e) => {
		if (!Ve || !J) return !1;
		let t = 0;
		for (let n of e.comments) n.author.id !== J && n.createdAt > t && (t = n.createdAt);
		if (!t) return !1;
		let n = Ve.get(e.id);
		return n === void 0 || n < t;
	}, tt = X.some($);
	t(() => {
		if (!J) {
			He(null);
			return;
		}
		let e = !0;
		return w.listReads().then((t) => e && He(t)), () => {
			e = !1;
		};
	}, [w, J]);
	let nt = Ve !== null, rt = Q?.comments.length;
	t(() => {
		B ? nt && (We((e) => e?.threadId === B ? e : {
			threadId: B,
			at: Ve.get(B) ?? 0
		}), w.markRead(B).then((e) => {
			e && He((t) => new Map(t).set(B, e));
		})) : We(null);
	}, [
		w,
		B,
		rt,
		nt
	]);
	let it = (e) => {
		for (let t of e.filter($)) w.markRead(t.id).then((e) => {
			e && He((n) => new Map(n).set(t.id, e));
		});
	}, at = async (e, t) => {
		try {
			let n = await w.create({
				project: O,
				page: E,
				anchor: R.anchor,
				body: e,
				mentions: t
			});
			K(n), z(null), V(n.id);
		} catch (e) {
			q(e);
		}
	}, ot = (e, t, n) => Ye(async () => {
		try {
			K(await w.reply(e, t, n));
		} catch (e) {
			q(e);
		}
	}), st = (e, t) => Ye(async (n) => {
		try {
			K(await w.setResolved(e.id, t, n)), t && !Oe && V(null);
		} catch (e) {
			q(e);
		}
	}), ct = async (e) => {
		if (window.confirm("Delete this thread and all its replies?")) try {
			await w.deleteThread(e.id), j((t) => t.filter((t) => t.id !== e.id)), V(null);
		} catch (e) {
			q(e);
		}
	}, lt = async (e, t) => {
		try {
			K(await w.deleteComment(e.id, t.id));
		} catch (e) {
			q(e);
		}
	}, ut = async (e) => {
		if (_e(e) && x) try {
			await x(e.anchor.state);
		} catch (e) {
			console.warn("Mettle Comments: restoreState() failed", e);
		}
		ce(e.anchor), await ge(), await ge(), Fe((e) => e + 1);
	}, dt = (e) => {
		let t = e.anchor.url || e.page;
		try {
			sessionStorage.setItem(fe, e.id);
		} catch {}
		C ? (Ke.current = !1, C(t)) : window.location.assign(t);
	}, ft = async (e) => {
		z(null);
		let t = me(e.anchor.url) || e.page;
		if (e.page !== E || e.anchor.url && t !== window.location.pathname + window.location.search) {
			dt(e);
			return;
		}
		P(e).hidden && await ut(e), V(e.id);
		let { y: n } = se(e.anchor);
		window.scrollTo({
			top: Math.max(0, n - window.innerHeight / 3),
			behavior: "smooth"
		});
	};
	t(() => {
		if (Ke.current) return;
		let e = null;
		try {
			e = sessionStorage.getItem(fe);
		} catch {}
		let t = e && Z.find((t) => t.id === e);
		if (t) {
			try {
				sessionStorage.removeItem(fe);
			} catch {}
			Ke.current = !0, setTimeout(() => ft(t), 300);
		}
	}, [Z]);
	let pt = async (e) => {
		try {
			await w.saveName(k.id, e), re({
				...k,
				name: e
			}), W(null), Y();
		} catch (e) {
			q(e);
		}
	}, mt = async () => {
		W(null), De(!1), V(null), z(null), N(!1), await w.auth.signOut();
	}, ht = document.documentElement.clientWidth - (Ee ? 372 : 0), gt = /* @__PURE__ */ _("div", {
		"data-mettle-ui": !0,
		className: "mc-root",
		children: [
			/* @__PURE__ */ _("div", {
				className: "mc-layer",
				children: [
					et.map((e) => {
						let t = P(e);
						if (t.hidden) return null;
						let n = e.comments[0]?.author;
						return /* @__PURE__ */ _("button", {
							className: `mc-pin${e.resolved ? " is-resolved" : ""}${e.id === B ? " is-open" : ""}${$(e) ? " is-unread" : ""}`,
							style: {
								left: t.x,
								top: t.y,
								"--mc-color": le(n?.id)
							},
							onClick: () => B === e.id ? V(null) : ft(e),
							title: `#${Ze.get(e.id)} · ${n?.name}`,
							children: [/* @__PURE__ */ g("span", { children: e.resolved ? /* @__PURE__ */ g(o, {
								size: 14,
								stroke: 3
							}) : ue(n?.name) }), e.comments.length > 1 && /* @__PURE__ */ g("em", { children: e.comments.length })]
						}, e.id);
					}),
					R && /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("span", {
						className: "mc-pin is-draft",
						style: {
							left: R.anchor.pageX,
							top: R.anchor.pageY,
							"--mc-color": le(k?.id)
						},
						children: /* @__PURE__ */ g("span", { children: /* @__PURE__ */ g(d, {
							size: 14,
							stroke: 3
						}) })
					}), /* @__PURE__ */ _(be, {
						x: R.anchor.pageX,
						y: R.anchor.pageY,
						docWidth: ht,
						children: [/* @__PURE__ */ _("div", {
							className: "mc-pop-head",
							children: [/* @__PURE__ */ _("span", {
								className: "mc-muted",
								children: ["New comment on ", R.anchor.label]
							}), /* @__PURE__ */ g("button", {
								className: "mc-icon",
								onClick: () => z(null),
								"aria-label": "Cancel",
								children: /* @__PURE__ */ g(p, {})
							})]
						}), /* @__PURE__ */ g(Se, {
							autoFocus: !0,
							placeholder: "Leave a comment… Type @ to mention someone",
							submitLabel: "Post",
							onSubmit: at,
							onCancel: () => z(null),
							members: Ie,
							selfId: k?.id,
							onMentionStart: Y
						})]
					})] }),
					Q && !R && (() => {
						let e = P(Q);
						return /* @__PURE__ */ g(be, {
							x: e.x,
							y: e.y,
							docWidth: ht,
							children: /* @__PURE__ */ g(xe, {
								thread: Q,
								newSince: Ue?.threadId === Q.id ? Ue.at : null,
								number: Ze.get(Q.id),
								user: k,
								members: Ie,
								membersById: Je,
								onMentionStart: Y,
								hidden: e.hidden,
								onReveal: () => ut(Q),
								onClose: () => V(null),
								onReply: (e, t) => ot(Q.id, e, t),
								onResolve: (e) => st(Q, e),
								onDeleteThread: () => ct(Q),
								onDeleteComment: (e) => lt(Q, e)
							})
						});
					})()
				]
			}),
			M && /* @__PURE__ */ _(h, { children: [F && /* @__PURE__ */ g("div", {
				className: "mc-hover",
				style: {
					left: F.x,
					top: F.y,
					width: F.w,
					height: F.h
				},
				children: /* @__PURE__ */ g("span", { children: F.label })
			}), /* @__PURE__ */ _("div", {
				className: "mc-banner",
				children: [
					"Click anything to comment on it · ",
					/* @__PURE__ */ g("kbd", { children: "Esc" }),
					" to cancel"
				]
			})] }),
			Ee && (() => {
				let e = (H === "all" ? [...X].sort((e, t) => e.page === t.page ? e.createdAt - t.createdAt : e.page === E ? -1 : t.page === E ? 1 : e.page.localeCompare(t.page)) : Z).filter((e) => Oe || !e.resolved), t = (H === "all" ? X : Z).filter((e) => e.resolved).length, n = null;
				return /* @__PURE__ */ _("aside", {
					className: "mc-panel",
					children: [
						/* @__PURE__ */ _("header", { children: [/* @__PURE__ */ g("strong", { children: "Comments" }), /* @__PURE__ */ g("button", {
							className: "mc-icon",
							onClick: () => De(!1),
							"aria-label": "Close",
							children: /* @__PURE__ */ g(p, {})
						})] }),
						/* @__PURE__ */ _("div", {
							className: "mc-tabs",
							role: "tablist",
							children: [/* @__PURE__ */ _("button", {
								role: "tab",
								"aria-selected": H === "page",
								className: H === "page" ? "is-on" : "",
								onClick: () => Ae("page"),
								children: ["This page ", /* @__PURE__ */ g("span", { children: Qe })]
							}), /* @__PURE__ */ _("button", {
								role: "tab",
								"aria-selected": H === "all",
								className: H === "all" ? "is-on" : "",
								onClick: () => Ae("all"),
								children: ["All pages ", /* @__PURE__ */ g("span", { children: $e })]
							})]
						}),
						/* @__PURE__ */ _("div", {
							className: "mc-toggle",
							children: [/* @__PURE__ */ _("label", { children: [
								/* @__PURE__ */ g("input", {
									type: "checkbox",
									checked: Oe,
									onChange: (e) => ke(e.target.checked)
								}),
								"Show resolved (",
								t,
								")"
							] }), e.some($) && /* @__PURE__ */ g("button", {
								className: "mc-link",
								onClick: () => it(e),
								children: "Mark all read"
							})]
						}),
						/* @__PURE__ */ _("ul", { children: [e.map((e) => {
							let t = e.comments[0], r = e.comments[e.comments.length - 1], i = e.page === E && P(e).hidden, a = H === "all" && e.page !== n ? e.page : null;
							return n = e.page, /* @__PURE__ */ _("li", { children: [a && /* @__PURE__ */ _("div", {
								className: "mc-page-heading",
								children: [a, a === E && /* @__PURE__ */ g("span", {
									className: "mc-muted",
									children: " · this page"
								})]
							}), /* @__PURE__ */ _("button", {
								className: e.id === B ? "is-active" : "",
								onClick: () => ft(e),
								children: [
									/* @__PURE__ */ _("div", {
										className: "mc-row",
										children: [
											/* @__PURE__ */ g(I, { author: t.author }),
											/* @__PURE__ */ g("strong", { children: t.author.name }),
											/* @__PURE__ */ _("span", {
												className: "mc-muted",
												children: [
													"#",
													Ze.get(e.id),
													" · ",
													de(r.createdAt)
												]
											}),
											$(e) && /* @__PURE__ */ g("i", {
												className: "mc-new-dot",
												"aria-label": "New"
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
								H === "all" ? "No comments in this project yet." : "No comments on this page yet.",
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
						className: `mc-tool${M ? " is-on" : ""}`,
						onClick: Xe,
						title: "Add a comment (C)",
						children: [g(M ? p : l, {}), M ? "Cancel" : "Comment"]
					}),
					/* @__PURE__ */ _("button", {
						className: `mc-tool${Ee ? " is-on" : ""}`,
						onClick: () => De((e) => !e),
						title: "All comments on this page",
						children: [
							/* @__PURE__ */ g(u, {}),
							"Threads ",
							/* @__PURE__ */ g("span", {
								className: "mc-count",
								children: Qe
							}),
							tt && /* @__PURE__ */ g("i", {
								className: "mc-unread-dot",
								"aria-label": "New comments"
							})
						]
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-tool mc-tool-icon",
						onClick: () => W("invite"),
						title: "Invite a teammate",
						"aria-label": "Invite a teammate",
						children: /* @__PURE__ */ g(ee, {})
					}),
					G.length > 0 && /* @__PURE__ */ _("div", {
						className: "mc-viewers",
						title: G.map((e) => `${e.name} · ${e.samePage ? "on this page" : `on ${e.page}`}`).join("\n"),
						"aria-label": `Also here: ${G.map((e) => `${e.name}, ${e.samePage ? "on this page" : `on ${e.page}`}`).join("; ")}`,
						children: [G.slice(0, 3).map((e) => /* @__PURE__ */ g(I, { author: e }, e.id)), G.length > 3 && /* @__PURE__ */ _("span", {
							className: "mc-avatar mc-more",
							children: ["+", G.length - 3]
						})]
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-me",
						onClick: () => W("profile"),
						title: `${k.name} · ${k.email}`,
						children: [/* @__PURE__ */ g(I, { author: k }), !je && /* @__PURE__ */ g("i", {
							className: "mc-offline",
							title: "Reconnecting…"
						})]
					})
				] }) : ie && /* @__PURE__ */ _("button", {
					className: "mc-tool",
					onClick: () => W("signin"),
					title: "Sign in to see and leave comments",
					children: [/* @__PURE__ */ g(c, {}), "Sign in to comment"]
				})
			}),
			U === "signin" && /* @__PURE__ */ g(Ce, {
				onSend: (e) => w.auth.sendLink(e),
				onClose: () => W(null)
			}),
			U === "invite" && k && /* @__PURE__ */ g(we, {
				onInvite: (e) => w.invite(e),
				onClose: () => W(null)
			}),
			U === "profile" && k && /* @__PURE__ */ g(Te, {
				user: k,
				onSave: pt,
				onSignOut: mt,
				onClose: () => W(null)
			}),
			Ne && /* @__PURE__ */ g("div", {
				className: "mc-toast",
				role: "alert",
				children: Ne
			})
		]
	});
	return a(gt, document.body);
}
function I({ author: e }) {
	return /* @__PURE__ */ g("span", {
		className: "mc-avatar",
		style: { "--mc-color": le(e?.id) },
		children: ue(e?.name)
	});
}
function be({ x: e, y: t, docWidth: n, children: r }) {
	let i = window.scrollX + n - 8, a = e + 24;
	return a + M > i && (a = e - 16 - M), a = Math.max(window.scrollX + 8, Math.min(a, i - M)), /* @__PURE__ */ g("div", {
		className: "mc-pop",
		style: {
			left: a,
			top: Math.max(8, t - 20),
			width: M
		},
		children: r
	});
}
function xe({ thread: e, number: n, newSince: i, user: a, members: s, membersById: c, onMentionStart: l, hidden: u, onReveal: d, onClose: ee, onReply: m, onResolve: v, onDeleteThread: y, onDeleteComment: b }) {
	let x = r(null), S = e.comments[0]?.author;
	return t(() => {
		x.current?.scrollTo({ top: x.current.scrollHeight });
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
						onClick: () => v(!e.resolved),
						title: e.resolved ? "Reopen" : "Resolve",
						children: /* @__PURE__ */ g(o, {})
					}),
					a && (e.createdBy === a.id || !e.createdBy && S?.id === a.id) && /* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: y,
						title: "Delete thread",
						children: /* @__PURE__ */ g(f, {})
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: ee,
						"aria-label": "Close",
						children: /* @__PURE__ */ g(p, {})
					})
				]
			})]
		}),
		u && /* @__PURE__ */ _("div", {
			className: "mc-note",
			children: [
				"What this comment is on isn't showing right now: it may be in a closed drawer, another tab or filter, or it may have changed.",
				" ",
				/* @__PURE__ */ g("button", {
					className: "mc-inline-link",
					onClick: d,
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
			ref: x,
			children: e.comments.map((e, t) => /* @__PURE__ */ _("li", { children: [/* @__PURE__ */ _("div", {
				className: "mc-row",
				children: [
					/* @__PURE__ */ g(I, { author: e.author }),
					/* @__PURE__ */ g("strong", { children: e.author.name }),
					/* @__PURE__ */ g("span", {
						className: "mc-muted",
						children: de(e.createdAt)
					}),
					i != null && e.author.id !== a?.id && e.createdAt > i && /* @__PURE__ */ g("i", {
						className: "mc-new-dot",
						"aria-label": "New"
					}),
					t > 0 && a && e.author.id === a.id && /* @__PURE__ */ g("button", {
						className: "mc-link",
						onClick: () => b(e),
						children: "Delete"
					})
				]
			}), /* @__PURE__ */ g(R, {
				body: e.body,
				mentions: e.mentions,
				membersById: c
			})] }, e.id))
		}),
		/* @__PURE__ */ g(Se, {
			placeholder: "Reply… Type @ to mention someone",
			submitLabel: "Reply",
			onSubmit: m,
			members: s,
			selfId: a?.id,
			onMentionStart: l
		}, e.id)
	] });
}
var L = (e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function R({ body: e, mentions: t, membersById: n }) {
	let r = (t || []).map((e) => n?.get(e)?.name).filter(Boolean);
	if (r.length === 0) return /* @__PURE__ */ g("p", { children: e });
	let i = RegExp(`(${r.map((e) => `@${L(e)}`).sort((e, t) => t.length - e.length).join("|")})`, "g");
	return /* @__PURE__ */ g("p", { children: e.split(i).map((e, t) => t % 2 ? /* @__PURE__ */ g("span", {
		className: "mc-mention",
		children: e
	}, t) : e) });
}
function Se({ placeholder: e, submitLabel: t, onSubmit: n, onCancel: a, autoFocus: o, members: s = [], selfId: c, onMentionStart: l }) {
	let [u, d] = i(""), [f, ee] = i(!1), [p, m] = i([]), [h, v] = i(null), [y, b] = i(0), x = r(null), S = h ? s.filter((e) => e.id !== c && e.name.toLowerCase().includes(h.q.toLowerCase())).slice(0, 6) : [], C = (e, t) => {
		let n = e.slice(0, t).match(/(^|\s)@([^\s@]{0,30})$/);
		n ? (h || l?.(), v({
			start: t - n[2].length - 1,
			q: n[2]
		}), b(0)) : h && v(null);
	}, w = (e) => {
		let t = x.current, n = t.selectionStart, r = `@${e.name} `;
		d(u.slice(0, h.start) + r + u.slice(n)), m((t) => t.some((t) => t.id === e.id) ? t : [...t, e]), v(null);
		let i = h.start + r.length;
		requestAnimationFrame(() => {
			t.focus(), t.setSelectionRange(i, i);
		});
	}, T = async () => {
		let e = u.trim();
		if (!e || f) return;
		let t = p.filter((t) => e.includes(`@${t.name}`)).map((e) => e.id);
		ee(!0);
		try {
			await n(e, t), d(""), m([]);
		} finally {
			ee(!1);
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
					children: [/* @__PURE__ */ g(I, { author: e }), e.name]
				}) }, e.id)), S.length === 0 && /* @__PURE__ */ g("li", {
					className: "mc-mentions-empty",
					children: s.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"
				})]
			}),
			/* @__PURE__ */ g("textarea", {
				ref: x,
				autoFocus: o,
				rows: 2,
				value: u,
				maxLength: 5e3,
				placeholder: e,
				onChange: (e) => {
					d(e.target.value), C(e.target.value, e.target.selectionStart);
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
					disabled: !u.trim() || f,
					onClick: T,
					children: t
				})]
			})
		]
	});
}
var z = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function B({ title: e, children: t, onClose: n, onSubmit: r }) {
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
function V({ title: e, intro: t, submitLabel: n, sentText: r, action: a, onClose: o }) {
	let [s, c] = i(""), [l, u] = i({
		busy: !1,
		error: null,
		sent: null
	}), d = s.trim(), f = z.test(d);
	return l.sent ? /* @__PURE__ */ _(B, {
		title: e,
		onClose: o,
		onSubmit: o,
		children: [/* @__PURE__ */ g("p", {
			className: "mc-muted",
			children: l.sent
		}), /* @__PURE__ */ g("div", {
			className: "mc-dialog-foot",
			children: /* @__PURE__ */ g("button", {
				type: "submit",
				className: "mc-primary",
				autoFocus: !0,
				children: "Done"
			})
		})]
	}) : /* @__PURE__ */ _(B, {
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
						onChange: (e) => c(e.target.value)
					}),
					l.error && /* @__PURE__ */ g("small", {
						className: "mc-error",
						children: l.error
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
					disabled: !f || l.busy,
					children: l.busy ? "Sending…" : n
				})]
			})
		]
	});
}
function Ce({ onSend: e, onClose: t }) {
	return /* @__PURE__ */ g(V, {
		title: "Sign in to comment",
		intro: "Enter the email you were invited with. We'll send you a one-time sign-in link.",
		submitLabel: "Send link",
		sentText: (e) => `Check ${e} for a sign-in link. Open it in this browser to start commenting.`,
		action: e,
		onClose: t
	});
}
function we({ onInvite: e, onClose: t }) {
	return /* @__PURE__ */ g(V, {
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
	return /* @__PURE__ */ _(B, {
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
export { F as MettleComments, S as createSupabaseApi };
