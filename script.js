const SUPABASE_URL = "https://rphqiyyuqppnaqoobhqj.supabase.co";
const SUPABASE_KEY = "sb_publishable_gKE9qXPMAibne1MJFQcGFg_cNREdVAZ";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let profiles = [];
let posts = [];
let comments = [];
let likes = [];
let follows = [];
let notifications = [];
let currentCommentPost = null;
let currentProfileId = null;
let pollQuestionCount = 0;
let tutorialIndex = 0;

const $ = id => document.getElementById(id);

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    }[char]));
}

function dateText(value) {
    if (!value) return "";
    return new Date(value).toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "short"
    });
}

function getProfile(id) {
    return profiles.find(profile => profile.id === id) || {
        id,
        username: "Utilisateur",
        avatar_url: null
    };
}

function avatarHTML(profile, className = "avatar") {
    const name = profile?.username || "Utilisateur";

    if (profile?.avatar_url) {
        return `<div class="${className}"><img src="${escapeHTML(profile.avatar_url)}" alt=""></div>`;
    }

    return `<div class="${className}">${escapeHTML(name.charAt(0).toUpperCase())}</div>`;
}

function showMessage(message, error = true) {
    const element = $("authMessage");
    element.textContent = message;
    element.style.color = error ? "var(--danger)" : "#36c98f";
}

function showAuth() {
    $("authScreen").classList.remove("hidden");
    $("app").classList.add("hidden");
}

function showApp() {
    $("authScreen").classList.add("hidden");
    $("app").classList.remove("hidden");
}

async function uploadImage(file, folder) {
    if (!file) return null;

    const extension = file.name.split(".").pop() || "jpg";
    const path = `${folder}/${currentUser.id}/${crypto.randomUUID()}.${extension}`;

    const { error } = await db.storage
        .from("comu-spider")
        .upload(path, file, {
            cacheControl: "3600",
            upsert: false
        });

    if (error) throw error;

    const { data } = db.storage
        .from("comu-spider")
        .getPublicUrl(path);

    return data.publicUrl;
}

async function loadData() {
    const [
        profileResult,
        postResult,
        commentResult,
        likeResult,
        followResult,
        notificationResult
    ] = await Promise.all([
        db.from("profiles").select("*"),
        db.from("posts").select("*").order("created_at", { ascending: false }),
        db.from("comments").select("*").order("created_at", { ascending: true }),
        db.from("likes").select("*"),
        db.from("follows").select("*"),
        db.from("notifications").select("*").order("created_at", { ascending: false })
    ]);

    const results = [
        profileResult,
        postResult,
        commentResult,
        likeResult,
        followResult,
        notificationResult
    ];

    const failed = results.find(result => result.error);

    if (failed) {
        console.error(failed.error);
        throw new Error("Impossible de charger certaines données. Vérifie les tables et les permissions Supabase.");
    }

    profiles = profileResult.data || [];
    posts = postResult.data || [];
    comments = commentResult.data || [];
    likes = likeResult.data || [];
    follows = followResult.data || [];
    notifications = notificationResult.data || [];

    renderAll();
}

function renderAll() {
    renderFeed();
    renderPeople();
    renderSubscriptions();
    renderNotifications();
    renderProfile();
    renderSettings();
    updateAvatars();
}

function updateAvatars() {
    const profile = getProfile(currentUser.id);

    const top = $("topAvatar");
    const quick = $("quickAvatar");

    if (profile.avatar_url) {
        top.innerHTML = `<img src="${escapeHTML(profile.avatar_url)}" alt="">`;
        quick.innerHTML = `<img src="${escapeHTML(profile.avatar_url)}" alt="">`;
    } else {
        const letter = escapeHTML((profile.username || "?").charAt(0).toUpperCase());
        top.textContent = letter;
        quick.textContent = letter;
    }
}

function renderFeed() {
    const container = $("feedList");

    if (!posts.length) {
        container.innerHTML = `<div class="empty-state">Aucune publication pour le moment.</div>`;
        return;
    }

    container.innerHTML = posts.map(post => {
        const author = getProfile(post.user_id);
        const postLikes = likes.filter(like => like.post_id === post.id);
        const liked = postLikes.some(like => like.user_id === currentUser.id);
        const disliked = (post.dislikes || []).includes(currentUser.id);
        const postComments = comments.filter(comment => comment.post_id === post.id && !comment.parent_id);
        const poll = Array.isArray(post.poll) ? post.poll : [];

        return `
        <article class="post-card">
            <div class="post-head">
                ${avatarHTML(author)}
                <div>
                    <div class="post-author">${escapeHTML(author.username)}</div>
                    <div class="post-date">${dateText(post.created_at)}</div>
                </div>
                ${post.user_id === currentUser.id
                    ? `<button class="post-menu" data-delete-post="${post.id}" type="button">•••</button>`
                    : ""}
            </div>

            ${post.content ? `<div class="post-text">${escapeHTML(post.content)}</div>` : ""}

            ${post.image_url
                ? `<img class="post-image" src="${escapeHTML(post.image_url)}" alt="Image de publication">`
                : ""}

            ${poll.map((question, questionIndex) => renderPoll(post, question, questionIndex)).join("")}

            <div class="post-stats">
                <span>${postLikes.length} j'aime</span>
                <span>${postComments.length} commentaires</span>
                <span>${post.views || 0} vues</span>
            </div>

            <div class="post-actions">
                <button class="action-button ${liked ? "selected" : ""}" data-like="${post.id}" type="button">♥ J'aime</button>
                <button class="action-button ${disliked ? "selected" : ""}" data-dislike="${post.id}" type="button">👎 Je n'aime pas</button>
                <button class="action-button" data-comments="${post.id}" type="button">💬 Commenter</button>
            </div>
        </article>`;
    }).join("");
}

function renderPoll(post, question, questionIndex) {
    const options = question.options || [];
    const votes = question.votes || {};
    const total = Object.values(votes).reduce((sum, value) => sum + Number(value || 0), 0);
    const voted = question.votesBy?.[currentUser.id];

    return `
    <div class="poll-card">
        <p class="poll-question">${escapeHTML(question.question || "Sondage")}</p>
        ${options.map((option, optionIndex) => {
            const count = Number(votes[optionIndex] || 0);
            const percentage = total ? Math.round(count / total * 100) : 0;

            return `
            <button class="poll-option ${voted === optionIndex ? "voted" : ""}"
                data-vote="${post.id}"
                data-question="${questionIndex}"
                data-option="${optionIndex}"
                type="button">
                ${escapeHTML(option.text || option)}
                ${voted !== undefined ? `<strong>${percentage}%</strong>` : ""}
            </button>
            ${voted !== undefined ? `
                <div class="poll-result">
                    <span style="width:${percentage}%"></span>
                </div>
            ` : ""}`;
        }).join("")}
        <p class="muted small">${total} vote(s)</p>
    </div>`;
}

function renderPeople() {
    const container = $("peopleList");
    const others = profiles.filter(profile => profile.id !== currentUser.id);

    if (!others.length) {
        container.innerHTML = `<div class="empty-state">Aucun autre membre pour le moment.</div>`;
        return;
    }

    container.innerHTML = others.map(profile => {
        const following = follows.some(follow =>
            follow.follower_id === currentUser.id &&
            follow.following_id === profile.id
        );

        return `
        <div class="person-card">
            ${avatarHTML(profile)}
            <div class="person-info">
                <strong>${escapeHTML(profile.username)}</strong>
                <small>Membre de Comu Spider</small>
            </div>
            <button class="${following ? "secondary" : "primary"}"
                data-follow="${profile.id}" type="button">
                ${following ? "Abonné" : "S'abonner"}
            </button>
        </div>`;
    }).join("");
}

function renderSubscriptions() {
    const container = $("subscriptionsList");

    const followedIds = follows
        .filter(follow => follow.follower_id === currentUser.id)
        .map(follow => follow.following_id);

    const followedProfiles = profiles.filter(profile =>
        followedIds.includes(profile.id)
    );

    if (!followedProfiles.length) {
        container.innerHTML = `<div class="empty-state">Tu ne suis personne pour le moment.</div>`;
        return;
    }

    container.innerHTML = followedProfiles.map(profile => `
        <div class="person-card">
            ${avatarHTML(profile)}
            <div class="person-info">
                <strong>${escapeHTML(profile.username)}</strong>
                <small>Membre de Comu Spider</small>
            </div>
            <button class="secondary" data-follow="${profile.id}" type="button">Se désabonner</button>
        </div>
    `).join("");
}

function renderNotifications() {
    const container = $("notificationsList");

    const mine = notifications.filter(notification =>
        notification.user_id === currentUser.id
    );

    $("notificationDot").classList.toggle(
        "hidden",
        !mine.some(notification => !notification.is_read)
    );

    if (!mine.length) {
        container.innerHTML = `<div class="empty-state">Aucune notification.</div>`;
        return;
    }

    container.innerHTML = mine.map(notification => `
        <div class="notification-item">
            <div>🔔</div>
            <div>
                <p>${escapeHTML(notification.message || notification.type || "Nouvelle notification")}</p>
                <small>${dateText(notification.created_at)}</small>
            </div>
        </div>
    `).join("");
}

function renderProfile(profileId = currentUser.id) {
    currentProfileId = profileId;

    const profile = getProfile(profileId);
    const mine = posts.filter(post => post.user_id === profileId);
    const followers = follows.filter(follow => follow.following_id === profileId).length;
    const following = follows.filter(follow => follow.follower_id === profileId).length;
    const ownProfile = profileId === currentUser.id;

    $("profileContent").innerHTML = `
        <div class="profile-header">
            <div class="profile-top">
                ${avatarHTML(profile, "profile-avatar")}
                <div>
                    <h2>${escapeHTML(profile.username)}</h2>
                    <p class="muted small">Membre de Comu Spider</p>
                </div>
            </div>

            <div class="profile-stats">
                <span><strong>${mine.length}</strong> publications</span>
                <span><strong>${followers}</strong> abonnés</span>
                <span><strong>${following}</strong> abonnements</span>
            </div>

            ${ownProfile ? `
                <div class="profile-controls">
                    <label class="secondary">
                        Changer ma photo
                        <input id="avatarUpload" type="file" accept="image/*" hidden>
                    </label>
                </div>
            ` : `
                <div class="profile-controls">
                    <button class="primary" data-follow="${profileId}" type="button">
                        ${follows.some(f => f.follower_id === currentUser.id && f.following_id === profileId)
                            ? "Se désabonner"
                            : "S'abonner"}
                    </button>
                </div>
            `}
        </div>

        <h2>Publications</h2>
        <div class="post-list">
            ${mine.length ? mine.map(post => {
                const author = getProfile(post.user_id);
                return `
                <article class="post-card">
                    <div class="post-head">
                        ${avatarHTML(author)}
                        <div>
                            <div class="post-author">${escapeHTML(author.username)}</div>
                            <div class="post-date">${dateText(post.created_at)}</div>
                        </div>
                    </div>
                    ${post.content ? `<div class="post-text">${escapeHTML(post.content)}</div>` : ""}
                    ${post.image_url ? `<img class="post-image" src="${escapeHTML(post.image_url)}" alt="">` : ""}
                    <div class="post-actions">
                        <button class="action-button" data-comments="${post.id}" type="button">💬 Commenter</button>
                    </div>
                </article>`;
            }).join("") : `<div class="empty-state">Aucune publication.</div>`}
        </div>
    `;
}

function renderSettings() {
    const profile = getProfile(currentUser.id);

    $("accountDetails").innerHTML = `
        <p><strong>Nom d'utilisateur :</strong> ${escapeHTML(profile.username)}</p>
        <p><strong>Email :</strong> ${escapeHTML(currentUser.email)}</p>
        <p><strong>ID du compte :</strong> ${escapeHTML(currentUser.id)}</p>
    `;

    const totalViews = posts.reduce((sum, post) => sum + Number(post.views || 0), 0);

    $("totalStats").innerHTML = `
        <p>Publications : <strong>${posts.length}</strong></p>
        <p>Commentaires : <strong>${comments.length}</strong></p>
        <p>Vues : <strong>${totalViews}</strong></p>
        <p>Membres : <strong>${profiles.length}</strong></p>
    `;
}

function changePage(page) {
    document.querySelectorAll(".page").forEach(element => {
        element.classList.add("hidden");
    });

    const target = $(page + "Page");
    if (target) target.classList.remove("hidden");

    document.querySelectorAll(".nav-button").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    if (page === "profile") renderProfile();
    if (page === "settings") renderSettings();
}

function openPostDialog() {
    $("postForm").reset();
    $("pollQuestions").innerHTML = "";
    $("pollBuilder").classList.remove("visible");
    pollQuestionCount = 0;
    $("postDialog").showModal();
}

function addPollQuestion() {
    if (pollQuestionCount >= 10) {
        alert("Maximum 10 questions.");
        return;
    }

    pollQuestionCount++;

    const number = pollQuestionCount;
    const editor = document.createElement("div");

    editor.className = "poll-question-editor";
    editor.dataset.pollQuestion = number;

    editor.innerHTML = `
        <div class="row-between">
            <strong>Question ${number}</strong>
            <button class="close-button" data-remove-question="${number}" type="button">×</button>
        </div>
        <textarea class="poll-question-text" maxlength="300" placeholder="Écris ta question..." required></textarea>
        <div class="poll-options"></div>
        <button class="secondary small-button" data-add-option="${number}" type="button">＋ Ajouter une réponse</button>
    `;

    $("pollQuestions").appendChild(editor);

    addPollOption(editor);
    addPollOption(editor);
}

function addPollOption(editor) {
    const options = editor.querySelector(".poll-options");

    if (options.children.length >= 6) {
        alert("Maximum 6 réponses.");
        return;
    }

    const input = document.createElement("input");
    input.className = "poll-option-text";
    input.placeholder = `Réponse ${options.children.length + 1}`;
    input.maxLength = 100;
    input.required = true;

    options.appendChild(input);
}

async function createPost(event) {
    event.preventDefault();

    const text = $("postText").value.trim();
    const imageFile = $("postImage").files[0];

    const poll = [];

    document.querySelectorAll(".poll-question-editor").forEach(editor => {
        const question = editor.querySelector(".poll-question-text").value.trim();
        const options = [...editor.querySelectorAll(".poll-option-text")]
            .map(input => input.value.trim())
            .filter(Boolean);

        if (question && options.length >= 2) {
            poll.push({
                question,
                options: options.map(option => ({ text: option })),
                votes: {},
                votesBy: {}
            });
        }
    });

    if (!text && !imageFile && !poll.length) {
        alert("Ajoute du texte, une image ou un sondage.");
        return;
    }

    try {
        const imageUrl = await uploadImage(imageFile, "posts");

        const { error } = await db.from("posts").insert({
            user_id: currentUser.id,
            content: text,
            image_url: imageUrl,
            poll,
            views: 0,
            dislikes: []
        });

        if (error) throw error;

        $("postDialog").close();
        await loadData();
    } catch (error) {
        console.error(error);
        alert("Impossible de publier : " + error.message);
    }
}

async function toggleLike(postId) {
    const existing = likes.find(like =>
        like.post_id === postId &&
        like.user_id === currentUser.id
    );

    if (existing) {
        const { error } = await db.from("likes")
            .delete()
            .eq("post_id", postId)
            .eq("user_id", currentUser.id);

        if (error) return alert(error.message);
    } else {
        const { error } = await db.from("likes").insert({
            post_id: postId,
            user_id: currentUser.id
        });

        if (error) return alert(error.message);
    }

    await loadData();
}

async function toggleFollow(profileId) {
    const existing = follows.find(follow =>
        follow.follower_id === currentUser.id &&
        follow.following_id === profileId
    );

    if (existing) {
        const { error } = await db.from("follows")
            .delete()
            .eq("follower_id", currentUser.id)
            .eq("following_id", profileId);

        if (error) return alert(error.message);
    } else {
        const { error } = await db.from("follows").insert({
            follower_id: currentUser.id,
            following_id: profileId
        });

        if (error) return alert(error.message);

        await db.from("notifications").insert({
            user_id: profileId,
            actor_id: currentUser.id,
            type: "follow",
            message: `${getProfile(currentUser.id).username} s'est abonné à ton profil`,
            is_read: false
        });
    }

    await loadData();
}

async function votePoll(postId, questionIndex, optionIndex) {
    const post = posts.find(item => item.id === postId);
    if (!post) return;

    const poll = Array.isArray(post.poll) ? structuredClone(post.poll) : [];
    const question = poll[questionIndex];

    if (!question) return;

    question.votes = question.votes || {};
    question.votesBy = question.votesBy || {};

    if (question.votesBy[currentUser.id] !== undefined) {
        alert("Tu as déjà voté pour cette question.");
        return;
    }

    question.votes[optionIndex] = Number(question.votes[optionIndex] || 0) + 1;
    question.votesBy[currentUser.id] = optionIndex;

    const { error } = await db.from("posts")
        .update({ poll })
        .eq("id", postId);

    if (error) {
        alert("Le vote n'a pas pu être enregistré. Vérifie les règles RLS de la table posts.");
        console.error(error);
        return;
    }

    await loadData();
}

async function deletePost(postId) {
    if (!confirm("Supprimer cette publication ?")) return;

    const { error } = await db.from("posts")
        .delete()
        .eq("id", postId)
        .eq("user_id", currentUser.id);

    if (error) return alert(error.message);

    await loadData();
}

function openComments(postId) {
    currentCommentPost = postId;
    $("commentText").value = "";
    renderComments();
    $("commentsDialog").showModal();

    const post = posts.find(item => item.id === postId);

    if (post) {
        db.from("posts")
            .update({ views: Number(post.views || 0) + 1 })
            .eq("id", postId)
            .then(({ error }) => {
                if (error) console.error(error);
            });
    }
}

function renderComments() {
    const postComments = comments.filter(comment =>
        comment.post_id === currentCommentPost
    );

    const roots = postComments.filter(comment => !comment.parent_id);

    $("commentsContent").innerHTML = roots.length
        ? roots.map(comment => renderComment(comment, postComments)).join("")
        : `<div class="empty-state">Aucun commentaire.</div>`;
}

function renderComment(comment, allComments) {
    const author = getProfile(comment.user_id);
    const replies = allComments.filter(reply => reply.parent_id === comment.id);

    return `
        <div class="comment">
            <div class="comment-meta">${escapeHTML(author.username)}</div>
            <p>${escapeHTML(comment.content)}</p>
            <small class="muted">${dateText(comment.created_at)}</small>
            <button class="reply-button" data-reply="${comment.id}" type="button">Répondre</button>
            <div class="reply-list">
                ${replies.map(reply => {
                    const replyAuthor = getProfile(reply.user_id);
                    return `
                        <div class="comment">
                            <div class="comment-meta">${escapeHTML(replyAuthor.username)}</div>
                            <p>${escapeHTML(reply.content)}</p>
                            <small class="muted">${dateText(reply.created_at)}</small>
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `;
}

async function sendComment(event) {
    event.preventDefault();

    const content = $("commentText").value.trim();
    if (!content) return;

    const { error } = await db.from("comments").insert({
        post_id: currentCommentPost,
        user_id: currentUser.id,
        content,
        parent_id: null
    });

    if (error) {
        alert("Impossible d'envoyer le commentaire : " + error.message);
        return;
    }

    $("commentText").value = "";
    await loadData();
    renderComments();
}

async function sendReply(commentId) {
    const content = prompt("Écris ta réponse :");
    if (!content || !content.trim()) return;

    const { error } = await db.from("comments").insert({
        post_id: currentCommentPost,
        user_id: currentUser.id,
        content: content.trim(),
        parent_id: commentId
    });

    if (error) {
        alert("Impossible d'envoyer la réponse : " + error.message);
        return;
    }

    await loadData();
    renderComments();
}

async function changeAvatar(file) {
    if (!file) return;

    try {
        const url = await uploadImage(file, "avatars");

        const { error } = await db.from("profiles")
            .update({ avatar_url: url })
            .eq("id", currentUser.id);

        if (error) throw error;

        await loadData();
    } catch (error) {
        alert("Impossible de changer la photo : " + error.message);
    }
}

function setTheme(theme) {
    document.body.classList.toggle("light", theme === "light");
    localStorage.setItem("comuSpiderTheme", theme);
}

function setCustomColor(color) {
    document.documentElement.style.setProperty("--accent", color);
    localStorage.setItem("comuSpiderAccent", color);
}

const tutorialSteps = [
    {
        title: "Bienvenue sur Comu Spider !",
        text: "Découvre ton espace communautaire et les différentes fonctionnalités.",
        image: "img/20261203202308.png"
    },
    {
        title: "Publier",
        text: "Tu peux publier un texte, ajouter une image ou créer un sondage.",
        image: "img/20261203202323.png"
    },
    {
        title: "La communauté",
        text: "Découvre les autres membres et abonne-toi à leurs profils.",
        image: "img/20261203202232.png"
    },
    {
        title: "Ton profil",
        text: "Retrouve tes publications et personnalise ta photo de profil.",
        image: "img/20261203202245.png"
    }
];

function showTutorial() {
    tutorialIndex = 0;
    renderTutorial();
    $("tutorialDialog").showModal();
}

function renderTutorial() {
    const step = tutorialSteps[tutorialIndex];

    $("tutorialContent").innerHTML = `
        <div class="tutorial-step">
            <h2>${step.title}</h2>
            <p>${step.text}</p>
            <img class="tutorial-image" src="${step.image}" alt="">
            <div class="tutorial-actions">
                <button id="tutorialSkip" class="tutorial-skip" type="button">Passer</button>
                <button id="tutorialNext" class="primary" type="button">
                    ${tutorialIndex === tutorialSteps.length - 1 ? "Terminer" : "Continuer"}
                </button>
            </div>
            <div class="tutorial-progress">Étape ${tutorialIndex + 1} sur ${tutorialSteps.length}</div>
        </div>
    `;

    $("tutorialSkip").addEventListener("click", () => {
        localStorage.setItem("comuSpiderTutorialSeen", "true");
        $("tutorialDialog").close();
    });

    $("tutorialNext").addEventListener("click", () => {
        if (tutorialIndex < tutorialSteps.length - 1) {
            tutorialIndex++;
            renderTutorial();
        } else {
            localStorage.setItem("comuSpiderTutorialSeen", "true");
            $("tutorialDialog").close();
        }
    });
}

async function register(event) {
    event.preventDefault();

    const username = $("registerName").value.trim();
    const email = $("registerEmail").value.trim();
    const password = $("registerPassword").value;

    if (!username || !email || !password) return;

    if (username.length < 3) {
        showMessage("Le nom d'utilisateur doit contenir au moins 3 caractères.");
        return;
    }

    if (password.length < 6) {
        showMessage("Le mot de passe doit contenir au moins 6 caractères.");
        return;
    }

    showMessage("Création du compte...", false);

    const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
            data: {
                username
            }
        }
    });

    if (error) {
        showMessage(error.message);
        return;
    }

    if (!data.session) {
        showMessage("Compte créé ! Vérifie tes emails pour confirmer ton adresse.", false);
        return;
    }

    currentUser = data.user;
    await startApp();
}

async function login(event) {
    event.preventDefault();

    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;

    showMessage("Connexion...", false);

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        showMessage("Email ou mot de passe incorrect.");
        return;
    }

    currentUser = data.user;
    await startApp();
}

async function startApp() {
    try {
        await loadData();
        showApp();

        const theme = localStorage.getItem("comuSpiderTheme") || "dark";
        const accent = localStorage.getItem("comuSpiderAccent") || "#7957ff";

        setTheme(theme);
        setCustomColor(accent);

        $("customColor").value = accent;

        if (!localStorage.getItem("comuSpiderTutorialSeen")) {
            showTutorial();
        }
    } catch (error) {
        console.error(error);
        showMessage(error.message);
        showAuth();
    }
}

async function logout() {
    await db.auth.signOut();
    currentUser = null;
    profiles = [];
    posts = [];
    comments = [];
    likes = [];
    follows = [];
    notifications = [];
    showAuth();
}

$("showLogin").addEventListener("click", () => {
    $("loginForm").classList.remove("hidden");
    $("registerForm").classList.add("hidden");
    $("showLogin").classList.add("active");
    $("showRegister").classList.remove("active");
    showMessage("");
});

$("showRegister").addEventListener("click", () => {
    $("registerForm").classList.remove("hidden");
    $("loginForm").classList.add("hidden");
    $("showRegister").classList.add("active");
    $("showLogin").classList.remove("active");
    showMessage("");
});

$("loginForm").addEventListener("submit", login);
$("registerForm").addEventListener("submit", register);
$("logoutButton").addEventListener("click", logout);

$("newPostTop").addEventListener("click", openPostDialog);
$("quickPostButton").addEventListener("click", openPostDialog);
$("postForm").addEventListener("submit", createPost);
$("commentForm").addEventListener("submit", sendComment);

$("togglePoll").addEventListener("click", () => {
    $("pollBuilder").classList.toggle("visible");

    if ($("pollBuilder").classList.contains("visible") && pollQuestionCount === 0) {
        addPollQuestion();
    }
});

$("addPollQuestion").addEventListener("click", addPollQuestion);

$("pollQuestions").addEventListener("click", event => {
    const addButton = event.target.closest("[data-add-option]");
    const removeButton = event.target.closest("[data-remove-question]");

    if (addButton) {
        const editor = addButton.closest(".poll-question-editor");
        addPollOption(editor);
    }

    if (removeButton) {
        const editor = removeButton.closest(".poll-question-editor");
        editor.remove();
        pollQuestionCount = $("pollQuestions").children.length;
    }
});

document.addEventListener("click", event => {
    const pageButton = event.target.closest("[data-page]");
    if (pageButton) changePage(pageButton.dataset.page);

    const closeButton = event.target.closest("[data-close]");
    if (closeButton) $(closeButton.dataset.close).close();

    const likeButton = event.target.closest("[data-like]");
    if (likeButton) toggleLike(likeButton.dataset.like);

    const followButton = event.target.closest("[data-follow]");
    if (followButton) toggleFollow(followButton.dataset.follow);

    const commentButton = event.target.closest("[data-comments]");
    if (commentButton) openComments(commentButton.dataset.comments);

    const deleteButton = event.target.closest("[data-delete-post]");
    if (deleteButton) deletePost(deleteButton.dataset.deletePost);

    const voteButton = event.target.closest("[data-vote]");
    if (voteButton) {
        votePoll(
            voteButton.dataset.vote,
            Number(voteButton.dataset.question),
            Number(voteButton.dataset.option)
        );
    }

    const replyButton = event.target.closest("[data-reply]");
    if (replyButton) sendReply(replyButton.dataset.reply);

    const dislikeButton = event.target.closest("[data-dislike]");
    if (dislikeButton) {
        const post = posts.find(item => item.id === dislikeButton.dataset.dislike);
        if (!post) return;

        const dislikes = post.dislikes || [];
        const alreadyDisliked = dislikes.includes(currentUser.id);

        post.dislikes = alreadyDisliked
            ? dislikes.filter(id => id !== currentUser.id)
            : [...dislikes, currentUser.id];

        renderFeed();
    }

    const themeButton = event.target.closest("[data-theme]");
    if (themeButton) setTheme(themeButton.dataset.theme);
});

$("profileContent").addEventListener("change", event => {
    if (event.target.id === "avatarUpload") {
        changeAvatar(event.target.files[0]);
    }
});

$("customColor").addEventListener("input", event => {
    setCustomColor(event.target.value);
});

$("replayTutorial").addEventListener("click", showTutorial);

document.querySelectorAll("dialog").forEach(dialog => {
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
});

db.auth.getSession().then(async ({ data, error }) => {
    if (error) {
        console.error(error);
        return;
    }

    if (data.session) {
        currentUser = data.session.user;
        await startApp();
    } else {
        showAuth();
    }
});

db.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
        currentUser = null;
        showAuth();
    }
});
