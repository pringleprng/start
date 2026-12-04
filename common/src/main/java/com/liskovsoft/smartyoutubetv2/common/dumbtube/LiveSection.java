package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import android.content.Context;

import androidx.annotation.Nullable;

import com.liskovsoft.mediaserviceinterfaces.ContentService;
import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;
import com.liskovsoft.mediaserviceinterfaces.data.MediaItem;
import com.liskovsoft.mediaserviceinterfaces.oauth.Account;
import com.liskovsoft.sharedutils.rx.RxHelper;
import com.liskovsoft.smartyoutubetv2.common.R;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.BrowseSection;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.ui.UiOptionItem;
import com.liskovsoft.smartyoutubetv2.common.app.presenters.AppDialogPresenter;
import com.liskovsoft.youtubeapi.service.YouTubeServiceManager;
import com.liskovsoft.youtubeapi.service.internal.MediaServiceData;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import io.reactivex.Observable;

/**
 * [DumbTube] "LIVE!" sidebar section, built from the Subscriptions feed:<br/>
 * - row 1 "Live now": subscriptions that are live right now. YouTube's live flag, plus YouTube's own
 *   "LIVE" overlay / "... watching" text as a fallback, because the flag depends on a tile style value
 *   that YouTube changes from time to time ({@link #isLiveNow}). Shown as soon as the first page is in;
 *   live streams found on later pages are added to it afterwards.<br/>
 * - row 2 "Upcoming": scheduled streams and premieres found in the loaded part of the feed<br/>
 * - row 3 "Past live streams": finished streams, newest to oldest (feed order). Scrolling to the end of
 *   the row loads older pages of the feed.<br/>
 * Past streams have no flag in YouTube's data; they are recognised by YouTube's "Streamed ... ago"
 * text in the video info line. English is the reliable one; a few other languages are matched on a
 * best-effort basis ({@link #STREAMED_MARKERS}).<br/>
 * SmartTube's "hide streams / upcoming in Subscriptions" filters would drop items before we see them,
 * so they are lifted while this section loads ({@link #withLiveStreamsVisible}).<br/>
 * A page that fails after the first one ends the scan with what was found, instead of an error.<br/>
 * Optionally (default on) the normal Subscriptions page drops all streams: live and finished ones
 * and upcoming ones, since they are all here ({@link #hideStreams}).<br/><br/>
 * Upstream hooks: BrowsePresenter initSectionMapping()/initRowAndGridMapping()/continueGroup(),
 * SidebarService.initSections(). Enabled once in the sidebar by {@link DumbTubeDefaults}.
 */
public final class LiveSection {
    /** Sidebar/section id. Below SidebarService.RESERVED_ID (100), far from MediaGroup.TYPE_* (0-22). */
    public static final int SECTION_ID = 77;
    /** Pages of the feed scanned on open. All of them, so live and upcoming streams further down are found too. */
    static final int FIRST_LOAD_MAX_PAGES = 6;
    /** "Load more" of the past row: stops at {@link #MORE_TARGET} new streams or this many pages. */
    static final int MORE_MAX_PAGES = 6;
    static final int MORE_TARGET = 12;
    private static final String NEXT_KEY_MARKER = "dumbtube_live_more";
    private static final String KEY_HIDE_STREAMS_IN_SUBSCRIPTIONS = "subs_hide_streams";
    /** Lower case. "Streamed 2 days ago" in YouTube's UI languages (English is the tested one). */
    static final String[] STREAMED_MARKERS = {
            "streamed",         // en
            "live übertragen",  // de
            "diffusé",          // fr
            "emitido",          // es
            "transmitido",      // pt
            "trasmesso",        // it
            "gestreamd",        // nl
            "transmitowan",     // pl
            "трансляция",       // ru
            "трансляція",       // uk
            "配信済み",           // ja
            "스트리밍",            // ko
    };
    /** Lower case, exact match. Thumbnail overlay text of a live video. */
    static final String[] LIVE_BADGES = {
            "live", "live now", "en direct", "en vivo", "ao vivo", "in diretta", "na żywo",
            "в эфире", "прямой эфир", "наживо", "ライブ", "실시간"
    };
    /** Lower case, exact match. Thumbnail overlay text of a scheduled stream / premiere. */
    static final String[] UPCOMING_BADGES = {"upcoming", "premiere", "scheduled"};
    /** Lower case. "Scheduled for 11/22/26, 8:00 PM" / "Premieres 11/22/26" in the info line. */
    static final String[] UPCOMING_MARKERS = {"scheduled for", "premieres", "waiting"};
    /** Lower case. "1.2K watching" in the info line of a live video. */
    static final String[] WATCHING_MARKERS = {
            "watching",         // en
            "zuschauer",        // de
            "spectateurs",      // fr
            "espectadores",     // es
            "assistindo",       // pt
            "spettatori",       // it
            "kijkers",          // nl
            "oglądających",     // pl
            "смотрят",          // ru
            "дивляться",        // uk
            "視聴中",             // ja
            "시청 중",            // ko
    };

    private LiveSection() {
    }

    // ---------- Settings ----------

    public static boolean isHideStreamsInSubscriptions(Context context) {
        return DumbTubePrefs.instance(context).getBoolean(KEY_HIDE_STREAMS_IN_SUBSCRIPTIONS, true);
    }

    public static void appendSettings(Context context, AppDialogPresenter dialog) {
        dialog.appendSingleSwitch(UiOptionItem.from(context.getString(R.string.dumbtube_subs_hide_streams),
                option -> DumbTubePrefs.instance(context).setBoolean(KEY_HIDE_STREAMS_IN_SUBSCRIPTIONS, option.isSelected()),
                isHideStreamsInSubscriptions(context)));
    }

    // ---------- Hooks ----------

    /**
     * Hook (BrowsePresenter.initRowAndGridMapping): the Subscriptions page without live, upcoming and
     * finished streams.
     * Items are removed in place (like SmartTube's own Shorts filter), so the group keeps its type and
     * its continuation still works.
     */
    public static Observable<MediaGroup> hideStreams(Context context, Observable<MediaGroup> subscriptions) {
        if (subscriptions == null || context == null) {
            return subscriptions;
        }

        Context appContext = context.getApplicationContext();

        return subscriptions.map(group -> {
            removeStreams(appContext, group);
            return group;
        });
    }

    /**
     * Hook (BrowsePresenter.initSectionMapping).
     */
    public static BrowseSection createSection(Context context) {
        return new BrowseSection(SECTION_ID, context.getString(R.string.dumbtube_live_section),
                BrowseSection.TYPE_ROW, R.drawable.dumbtube_icon_live_subs, true);
    }

    /**
     * Hook (BrowsePresenter.initRowAndGridMapping). One subscription = one visit of the tab:<br/>
     * - the last result for this account is shown at once if it's under {@link #CACHE_SHOW_MAX_AGE_MS} old
     *   (coming back from a stream is instant); under {@link #CACHE_NO_RELOAD_MS} that's all (fast tab flipping)<br/>
     * - otherwise / then the feed is read again: see {@link #loadRows}. With the cache on screen it updates
     *   quietly (Live now after the first page, the rest once at the end); without it, rows fill in page by
     *   page.<br/>
     * Leaving the tab stops the reading (the emitter is disposed).
     */
    public static Observable<List<MediaGroup>> rowsObserve(Context context) {
        Titles titles = new Titles(context.getString(R.string.dumbtube_live_now),
                context.getString(R.string.dumbtube_live_upcoming), context.getString(R.string.dumbtube_live_past));

        return RxHelper.create(emitter -> {
            String account = currentAccount();
            Cache cache = sCache;
            int plan = planVisit(cache, account, System.currentTimeMillis());

            if (plan == SHOW_CACHE_ONLY) {
                emitter.onNext(new ArrayList<>(cache.rows)); // with "load more" and all
                emitter.onComplete();
                return;
            }

            if (plan == SHOW_CACHE_AND_RELOAD) {
                emitter.onNext(withoutMore(cache.rows));
            }

            RowsCallback callback = new RowsCallback() {
                @Override
                public void onRows(List<MediaGroup> rows) {
                    if (!emitter.isDisposed()) {
                        emitter.onNext(rows);
                    }
                }

                @Override
                public boolean isCancelled() {
                    return emitter.isDisposed();
                }
            };

            withLiveStreamsVisible(() -> {
                List<LiveGroup> result = loadRows(subscriptionsFeed(), titles, sLoadIds.incrementAndGet(),
                        plan == SHOW_CACHE_AND_RELOAD, callback);
                if (result != null) { // finished (not left halfway)
                    sCache = result.isEmpty() ? null : new Cache(account, System.currentTimeMillis(), result);
                }
                return null;
            });

            emitter.onComplete();
        });
    }

    static final class Titles {
        final String live;
        final String upcoming;
        final String past;

        Titles(String live, String upcoming, String past) {
            this.live = live;
            this.upcoming = upcoming;
            this.past = past;
        }
    }

    // ---------- Remembered result ----------

    /** Show the remembered result at once when it's younger than this... */
    static final long CACHE_SHOW_MAX_AGE_MS = 30 * 60_000;
    /** ...and don't read the feed again at all when it's younger than this (flipping through the tabs). */
    static final long CACHE_NO_RELOAD_MS = 20_000;
    static final int LOAD = 0;
    static final int SHOW_CACHE_AND_RELOAD = 1;
    static final int SHOW_CACHE_ONLY = 2;
    private static final AtomicInteger sLoadIds = new AtomicInteger();
    private static volatile Cache sCache;

    static final class Cache {
        final String account;
        final long timeMs;
        final List<LiveGroup> rows;

        Cache(String account, long timeMs, List<LiveGroup> rows) {
            this.account = account;
            this.timeMs = timeMs;
            this.rows = Collections.unmodifiableList(new ArrayList<>(rows));
        }
    }

    static int planVisit(@Nullable Cache cache, String account, long nowMs) {
        if (cache == null || !cache.account.equals(account)) {
            return LOAD;
        }

        long age = nowMs - cache.timeMs;

        if (age < 0 || age >= CACHE_SHOW_MAX_AGE_MS) {
            return LOAD;
        }

        return age < CACHE_NO_RELOAD_MS ? SHOW_CACHE_ONLY : SHOW_CACHE_AND_RELOAD;
    }

    /**
     * Remembered rows while the feed is read again: no "load more" (that comes with the fresh rows), and not
     * final, so they don't remove anything.
     */
    private static List<MediaGroup> withoutMore(List<LiveGroup> rows) {
        List<MediaGroup> result = new ArrayList<>();
        for (LiveGroup row : rows) {
            result.add(new LiveGroup(row.mTitle, row.mItems, null, row.mLoadId, row.mRank, false));
        }
        return result;
    }

    private static String currentAccount() {
        try {
            Account account = YouTubeServiceManager.instance().getSignInService().getSelectedAccount();
            return account != null ? account.getId() + ":" + account.getName() : "-";
        } catch (RuntimeException e) {
            return "-";
        }
    }

    // ---------- Reading the feed ----------

    /**
     * The Subscriptions feed, page by page.
     */
    interface Feed {
        @Nullable
        MediaGroup first() throws Exception;

        /** Null at the end of the feed. */
        @Nullable
        MediaGroup next(MediaGroup page) throws Exception;
    }

    interface RowsCallback {
        void onRows(List<MediaGroup> rows);

        /** The tab was left: stop reading. */
        boolean isCancelled();
    }

    private static Feed subscriptionsFeed() {
        ContentService service = YouTubeServiceManager.instance().getContentService();

        return new Feed() {
            @Override
            public MediaGroup first() {
                return service.getSubscriptions();
            }

            @Override
            public MediaGroup next(MediaGroup page) {
                return service.continueGroup(page);
            }
        };
    }

    /**
     * Reads up to {@link #FIRST_LOAD_MAX_PAGES} pages and sends the rows. Every row carries this load's id;
     * LiveGridRows adds rows of the same load to what's shown and replaces rows of an older load (unless
     * nothing changed).<br/>
     * - normal: after the first page all rows found so far, then after each page only the new videos;<br/>
     * - quiet (the remembered result is on screen): "Live now" after the first page, nothing in between;<br/>
     * - both end with every row in full, marked final (LiveGridRows then drops rows this load didn't have),
     *   "Past live streams" with "load more". Only the final rows offer "load more", so SmartTube's
     *   auto-continue can't start a second reader halfway.<br/>
     * An error on the first page is passed on (shown as usual); on a later page it ends the scan with what was
     * found. Returns the final rows, or null when the tab was left before the end.
     */
    @Nullable
    static List<LiveGroup> loadRows(Feed feed, Titles titles, int loadId, boolean quiet, RowsCallback callback)
            throws Exception {
        MediaGroup page = feed.first();
        Set<String> seen = new HashSet<>();
        List<MediaItem> live = new ArrayList<>();
        List<MediaItem> upcoming = new ArrayList<>();
        List<MediaItem> past = new ArrayList<>();

        collect(page, live, upcoming, past, seen);

        if (callback.isCancelled()) {
            return null;
        }

        if (quiet) {
            if (!live.isEmpty()) {
                callback.onRows(Collections.singletonList(row(titles.live, live, 0, null, loadId, RANK_LIVE, false)));
            }
        } else {
            sendIfAny(callback, rows(titles, live, upcoming, past, 0, 0, 0, null, loadId, false));
        }

        int liveSent = live.size();
        int upcomingSent = upcoming.size();
        int pastSent = past.size();
        MediaGroup last = page; // last page that loaded: where "Past live streams" continues from

        for (int pages = 1; hasNextPage(last) && pages < FIRST_LOAD_MAX_PAGES; pages++) {
            MediaGroup next;
            try {
                next = feed.next(last);
            } catch (Exception e) {
                break; // keep what was found; "load more" retries from here
            }
            if (callback.isCancelled()) {
                return null;
            }
            if (next == null) {
                break;
            }
            collect(next, live, upcoming, past, seen);
            last = next;

            if (!quiet) { // only the videos this page added
                sendIfAny(callback, rows(titles, live, upcoming, past, liveSent, upcomingSent, pastSent, null, loadId, false));
                liveSent = live.size();
                upcomingSent = upcoming.size();
                pastSent = past.size();
            }
        }

        List<LiveGroup> result = rows(titles, live, upcoming, past, 0, 0, 0, last, loadId, true);
        sendIfAny(callback, result);
        return result;
    }

    static final int RANK_LIVE = 0;
    static final int RANK_UPCOMING = 1;
    static final int RANK_PAST = 2;

    /**
     * Rows with the items from the given index on (0 = whole row). Empty rows are left out.
     */
    private static List<LiveGroup> rows(Titles titles, List<MediaItem> live, List<MediaItem> upcoming, List<MediaItem> past,
                                        int liveFrom, int upcomingFrom, int pastFrom, @Nullable MediaGroup cursor, int loadId,
                                        boolean isFinal) {
        List<LiveGroup> rows = new ArrayList<>();
        addRow(rows, row(titles.live, live, liveFrom, null, loadId, RANK_LIVE, false));
        addRow(rows, row(titles.upcoming, upcoming, upcomingFrom, null, loadId, RANK_UPCOMING, false));
        addRow(rows, row(titles.past, past, pastFrom, cursor, loadId, RANK_PAST, false));
        if (isFinal && !rows.isEmpty()) {
            // Only the last one: LiveGridRows handles rows one by one and drops stale ones after this row,
            // when all rows of the load are in
            rows.get(rows.size() - 1).mFinal = true;
        }
        return rows;
    }

    private static LiveGroup row(String title, List<MediaItem> items, int from, @Nullable MediaGroup cursor, int loadId,
                                 int rank, boolean isFinal) {
        return new LiveGroup(title, new ArrayList<>(items.subList(Math.min(from, items.size()), items.size())), cursor,
                loadId, rank, isFinal);
    }

    private static void addRow(List<LiveGroup> rows, LiveGroup row) {
        if (!row.isEmpty()) {
            rows.add(row);
        }
    }

    private static void sendIfAny(RowsCallback callback, List<LiveGroup> rows) {
        if (!rows.isEmpty()) {
            callback.onRows(new ArrayList<>(rows));
        }
    }

    private static boolean hasNextPage(@Nullable MediaGroup page) {
        return page != null && page.getNextPageKey() != null;
    }

    // ---------- Shown rows (used by LiveGridRows) ----------

    /** What LiveGridRows does with a row that arrives for a category already on screen. */
    public static final int MERGE_ADD = 0;      // same load: add the videos that aren't there yet
    public static final int MERGE_KEEP = 1;     // older load, same videos: leave the screen alone
    public static final int MERGE_REPLACE = 2;  // older load, different videos: rebuild the category in place

    /**
     * Same load: add. Another load: keep when the shown videos are the same (or the new row just continues
     * them), otherwise replace. Ids in screen order.
     */
    public static int mergeAction(int shownLoadId, List<String> shownIds, int newLoadId, List<String> newIds) {
        if (shownLoadId == newLoadId) {
            return MERGE_ADD;
        }

        if (newIds.size() >= shownIds.size() && newIds.subList(0, shownIds.size()).equals(shownIds)) {
            return newIds.size() == shownIds.size() ? MERGE_KEEP : MERGE_ADD;
        }

        return MERGE_REPLACE;
    }

    /** Load id of a LIVE! row; -1 for anything else. */
    public static int loadIdOf(@Nullable MediaGroup group) {
        return group instanceof LiveGroup ? ((LiveGroup) group).mLoadId : -1;
    }

    /** Position of a LIVE! row: Live now, Upcoming, Past live streams. */
    public static int rankOf(@Nullable MediaGroup group) {
        return group instanceof LiveGroup ? ((LiveGroup) group).mRank : Integer.MAX_VALUE;
    }

    /** True for the last row a load sends: rows from other loads still on screen are stale after it. */
    public static boolean isFinalRow(@Nullable MediaGroup group) {
        return group instanceof LiveGroup && ((LiveGroup) group).mFinal;
    }

    /**
     * Hook (BrowsePresenter.continueGroup): the past-streams row continues through the Subscriptions feed.
     */
    public static Observable<MediaGroup> continuation(Context context, MediaGroup mediaGroup, Observable<MediaGroup> upstream) {
        if (mediaGroup != null && !(mediaGroup instanceof LiveGroup)
                && mediaGroup.getType() == MediaGroup.TYPE_SUBSCRIPTIONS && upstream != null && context != null) {
            // Next pages of the normal Subscriptions page
            Context appContext = context.getApplicationContext();
            return upstream.map(group -> {
                removeStreams(appContext, group);
                return group;
            });
        }

        if (!(mediaGroup instanceof LiveGroup)) {
            return upstream;
        }

        LiveGroup group = (LiveGroup) mediaGroup;

        return RxHelper.fromCallable(() -> withLiveStreamsVisible(() -> loadMorePast(subscriptionsFeed(), group)));
    }

    /**
     * More of "Past live streams": scans on from the row's last page until {@link #MORE_TARGET} new ones are
     * found (at most {@link #MORE_MAX_PAGES} pages). Null when there's nothing more. An error after something
     * was found returns what was found (the next scroll retries from the last good page).
     */
    @Nullable
    static LiveGroup loadMorePast(Feed feed, LiveGroup group) throws Exception {
        MediaGroup last = group.mCursor;
        Set<String> seen = new HashSet<>(group.mSeen);
        List<MediaItem> past = new ArrayList<>();

        for (int pages = 0; hasNextPage(last) && past.size() < MORE_TARGET && pages < MORE_MAX_PAGES; pages++) {
            MediaGroup next;
            try {
                next = feed.next(last);
            } catch (Exception e) {
                if (past.isEmpty()) {
                    throw e;
                }
                break;
            }
            if (next == null) {
                break;
            }
            collect(next, null, null, past, seen);
            last = next;
        }

        if (past.isEmpty()) {
            return null;
        }

        LiveGroup more = new LiveGroup(group.mTitle, past, last, group.mLoadId, group.mRank, false);
        more.mSeen.addAll(seen);
        return more;
    }

    private interface Loader<T> {
        T load() throws Exception;
    }

    private static final int[] STREAM_FILTERS = {MediaServiceData.CONTENT_STREAMS_SUBSCRIPTIONS, MediaServiceData.CONTENT_UPCOMING_SUBSCRIPTIONS};
    private static final Object sFilterLock = new Object();
    private static final List<Integer> sLiftedFilters = new ArrayList<>();
    private static int sFilterUsers;

    /**
     * Runs the loader with SmartTube's "hide streams / upcoming in Subscriptions" content filters switched
     * off, so live and upcoming items reach us, then puts the user's settings back. SmartTube reads them at
     * the start of every page request. Counted: when two LIVE! loads overlap (first load and "load more"),
     * the filters stay off until the last one is done.
     */
    private static <T> T withLiveStreamsVisible(Loader<T> loader) throws Exception {
        liftStreamFilters();

        try {
            return loader.load();
        } finally {
            restoreStreamFilters();
        }
    }

    private static void liftStreamFilters() {
        synchronized (sFilterLock) {
            if (sFilterUsers++ > 0) {
                return; // already off for a load that is still running
            }

            MediaServiceData data = MediaServiceData.instance();
            if (data == null) {
                return;
            }

            for (int filter : STREAM_FILTERS) {
                if (data.isContentHidden(filter)) {
                    data.setContentHidden(filter, false);
                    sLiftedFilters.add(filter);
                }
            }
        }
    }

    private static void restoreStreamFilters() {
        synchronized (sFilterLock) {
            if (--sFilterUsers > 0) {
                return; // another LIVE! load still needs them off
            }

            MediaServiceData data = MediaServiceData.instance();
            if (data != null) {
                for (int filter : sLiftedFilters) {
                    data.setContentHidden(filter, true);
                }
            }
            sLiftedFilters.clear();
        }
    }

    // ---------- Classification ----------

    static void removeStreams(Context context, @Nullable MediaGroup group) {
        if (group == null || !isHideStreamsInSubscriptions(context)) {
            return;
        }

        removeStreams(group.getMediaItems());
    }

    /**
     * Removes live, upcoming (scheduled) and finished streams. Normal uploads stay.
     */
    static void removeStreams(@Nullable List<MediaItem> items) {
        if (items == null) {
            return;
        }

        try {
            for (Iterator<MediaItem> iterator = items.iterator(); iterator.hasNext(); ) {
                MediaItem item = iterator.next();
                if (item != null
                        && (isLiveNow(item.isLive(), item.getBadgeText(), item.getSecondTitle(), item.getDurationMs())
                            || isUpcomingStream(item.isUpcoming(), item.getBadgeText(), item.getSecondTitle(), item.getDurationMs())
                            || isPastStream(item.getSecondTitle(), item.getProductionDate()))) {
                    iterator.remove();
                }
            }
        } catch (UnsupportedOperationException e) {
            // Read-only list: leave the page as it is
        }
    }

    private static void collect(@Nullable MediaGroup page, @Nullable List<MediaItem> live, @Nullable List<MediaItem> upcoming,
                                List<MediaItem> past, Set<String> seen) {
        if (page != null) {
            classify(page.getMediaItems(), live, upcoming, past, seen);
        }
    }

    /**
     * Sorts feed items into live / upcoming / past. A null list means "don't collect this kind".
     * Normal uploads and Shorts are skipped.
     */
    static void classify(@Nullable List<MediaItem> items, @Nullable List<MediaItem> live, @Nullable List<MediaItem> upcoming,
                         List<MediaItem> past, Set<String> seen) {
        if (items == null) {
            return;
        }

        for (MediaItem item : items) {
            if (item == null || item.getVideoId() == null || item.isShorts() || !seen.add(item.getVideoId())) {
                continue;
            }

            if (isUpcomingStream(item.isUpcoming(), item.getBadgeText(), item.getSecondTitle(), item.getDurationMs())) {
                if (upcoming != null) {
                    upcoming.add(item);
                }
            } else if (isLiveNow(item.isLive(), item.getBadgeText(), item.getSecondTitle(), item.getDurationMs())) {
                if (live != null) {
                    live.add(item);
                }
            } else if (isPastStream(item.getSecondTitle(), item.getProductionDate())) {
                past.add(item);
            }
        }
    }

    /**
     * Live right now: YouTube's flag, or the "LIVE" thumbnail overlay, or "... watching" on a video
     * without a length (finished streams have a length and say "Streamed ...").
     */
    static boolean isLiveNow(boolean liveFlag, @Nullable String badge, @Nullable CharSequence info, long durationMs) {
        if (liveFlag) {
            return true;
        }

        if (badge != null) {
            String lowerBadge = badge.trim().toLowerCase(Locale.ROOT);
            for (String liveBadge : LIVE_BADGES) {
                if (lowerBadge.equals(liveBadge)) {
                    return true;
                }
            }
        }

        return durationMs <= 0 && containsAny(info, WATCHING_MARKERS) && !containsAny(info, STREAMED_MARKERS);
    }

    /**
     * Scheduled stream or premiere: YouTube's flag, or an "UPCOMING" overlay, or "Scheduled for ..." /
     * "Premieres ..." / "... waiting" on a video without a length.
     */
    static boolean isUpcomingStream(boolean upcomingFlag, @Nullable String badge, @Nullable CharSequence info, long durationMs) {
        if (upcomingFlag) {
            return true;
        }

        if (badge != null) {
            String lowerBadge = badge.trim().toLowerCase(Locale.ROOT);
            for (String upcomingBadge : UPCOMING_BADGES) {
                if (lowerBadge.equals(upcomingBadge)) {
                    return true;
                }
            }
        }

        return durationMs <= 0 && containsAny(info, UPCOMING_MARKERS);
    }

    static boolean isPastStream(@Nullable CharSequence info, @Nullable String published) {
        return containsAny(info, STREAMED_MARKERS) || containsAny(published, STREAMED_MARKERS);
    }

    private static boolean containsAny(@Nullable CharSequence text, String[] markers) {
        if (text == null || text.length() == 0) {
            return false;
        }

        String lower = text.toString().toLowerCase(Locale.ROOT);

        for (String marker : markers) {
            if (lower.contains(marker)) {
                return true;
            }
        }

        return false;
    }

    /**
     * A row of the LIVE! section. Keeps the Subscriptions page to continue from.
     */
    static final class LiveGroup implements MediaGroup {
        private final String mTitle;
        private final List<MediaItem> mItems;
        @Nullable
        private final MediaGroup mCursor;
        private final Set<String> mSeen = new HashSet<>();
        private final int mLoadId;
        private final int mRank;
        private boolean mFinal;

        LiveGroup(String title, List<MediaItem> items, @Nullable MediaGroup cursor, int loadId, int rank, boolean isFinal) {
            mTitle = title;
            mItems = items;
            mCursor = cursor;
            mLoadId = loadId;
            mRank = rank;
            mFinal = isFinal;
            for (MediaItem item : items) {
                mSeen.add(item.getVideoId());
            }
        }

        @Override
        public int getType() {
            return SECTION_ID;
        }

        @Nullable
        @Override
        public List<MediaItem> getMediaItems() {
            return mItems;
        }

        @Override
        public String getTitle() {
            return mTitle;
        }

        @Override
        public String getChannelId() {
            return null;
        }

        @Override
        public String getParams() {
            return null;
        }

        @Override
        public String getReloadPageKey() {
            return null;
        }

        @Override
        public String getNextPageKey() {
            return hasNextPage(mCursor) ? NEXT_KEY_MARKER : null; // end of the feed: nothing to load
        }

        @Override
        public String getChannelUrl() {
            return null;
        }

        @Override
        public boolean isEmpty() {
            return mItems == null || mItems.isEmpty();
        }
    }
}
