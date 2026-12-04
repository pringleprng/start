package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;
import com.liskovsoft.mediaserviceinterfaces.data.MediaItem;

import org.junit.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

/**
 * [DumbTube] LIVE! section: stream detection and loading the rows from feed pages (plain JUnit, no Android needed).
 */
public class LiveSectionTest {
    @Test
    public void detectsPastStreams() {
        assertTrue(LiveSection.isPastStream("Some Channel • 12K views • Streamed 2 days ago", null));
        assertTrue(LiveSection.isPastStream(null, "Streamed 3 hours ago"));
        assertTrue(LiveSection.isPastStream("1.2K views • STREAMED 1 week ago", null));
        assertTrue(LiveSection.isPastStream("Kanal • 500 Aufrufe • Vor 2 Tagen live übertragen", null));
        assertTrue(LiveSection.isPastStream("Chaîne • 3 k vues • Diffusé il y a 2 jours", null));
        assertTrue(LiveSection.isPastStream("Canal • 1 mil visualizações • Transmitido há 2 dias", null));
    }

    @Test
    public void detectsLiveNow() {
        // YouTube's flag
        assertTrue(LiveSection.isLiveNow(true, null, null, 0));
        // Flag missing: "LIVE" thumbnail overlay
        assertTrue(LiveSection.isLiveNow(false, "LIVE", "Some Channel • 1.2K watching", 0));
        assertTrue(LiveSection.isLiveNow(false, " live ", null, 0));
        // Flag and overlay missing: "... watching" on a video without a length
        assertTrue(LiveSection.isLiveNow(false, null, "Some Channel • 1.2K watching", 0));
    }

    @Test
    public void notLiveNow() {
        // Finished stream: has a length and says "Streamed"
        assertFalse(LiveSection.isLiveNow(false, "2:13:45", "Some Channel • 12K views • Streamed 2 days ago", 8_025_000));
        // Regular upload
        assertFalse(LiveSection.isLiveNow(false, "12:34", "Some Channel • 3K views • 2 days ago", 754_000));
        // "watching" text but the video has a length (e.g. a finished premiere)
        assertFalse(LiveSection.isLiveNow(false, "10:00", "Some Channel • 120 watching", 600_000));
        // A title-like badge that merely contains "live"
        assertFalse(LiveSection.isLiveNow(false, "LIVE AT WEMBLEY", null, 1_000));
    }

    @Test
    public void detectsUpcoming() {
        assertTrue(LiveSection.isUpcomingStream(true, null, null, 0));
        assertTrue(LiveSection.isUpcomingStream(false, "UPCOMING", null, 0));
        assertTrue(LiveSection.isUpcomingStream(false, null, "Channel • Scheduled for 11/22/26, 8:00 PM", 0));
        assertTrue(LiveSection.isUpcomingStream(false, null, "Channel • 52 waiting • Premieres 11/22/26", 0));
        // Normal upload / finished premiere with a length
        assertFalse(LiveSection.isUpcomingStream(false, "12:34", "Channel • 3K views • 2 days ago", 754_000));
        assertFalse(LiveSection.isUpcomingStream(false, "10:00", "Channel • Premiered 3 days ago", 600_000));
    }

    @Test
    public void ignoresRegularUploads() {
        assertFalse(LiveSection.isPastStream("Some Channel • 12K views • 2 days ago", "2 days ago"));
        assertFalse(LiveSection.isPastStream("Premiered 3 days ago", null));
        assertFalse(LiveSection.isPastStream(null, null));
        assertFalse(LiveSection.isPastStream("", ""));
    }

    @Test
    public void subscriptionsPageDropsAllStreams() {
        MediaItem upload = item("upload", false, "12:34", "Channel • 3K views • 2 days ago", 754_000);
        MediaItem live = item("live", true, "LIVE", "Channel • 1.2K watching", 0);
        MediaItem past = item("past", false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000);
        MediaItem liveNoFlag = item("liveNoFlag", false, null, "Channel • 300 watching", 0);
        MediaItem upcoming = item("upcoming", false, "UPCOMING", "Channel • Scheduled for 11/22/26, 8:00 PM", 0);
        MediaItem upcomingNoBadge = item("upcomingNoBadge", false, null, "Channel • Premieres 11/22/26", 0);
        List<MediaItem> page = new ArrayList<>(Arrays.asList(live, upload, past, liveNoFlag, upcoming, upcomingNoBadge, null));

        LiveSection.removeStreams(page);

        assertEquals(Arrays.asList(upload, null), page);
    }

    @Test
    public void liveSectionSortsIntoThreeRows() {
        MediaItem upload = item("upload", false, "12:34", "Channel • 3K views • 2 days ago", 754_000);
        MediaItem live = item("live", true, "LIVE", "Channel • 1.2K watching", 0);
        MediaItem upcoming = item("upcoming", false, "UPCOMING", "Channel • Scheduled for 11/22/26, 8:00 PM", 0);
        MediaItem past = item("past", false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000);
        List<MediaItem> liveRow = new ArrayList<>();
        List<MediaItem> upcomingRow = new ArrayList<>();
        List<MediaItem> pastRow = new ArrayList<>();

        LiveSection.classify(Arrays.asList(upload, live, upcoming, past, live), liveRow, upcomingRow, pastRow, new HashSet<>());

        assertEquals(Arrays.asList(live), liveRow); // duplicates dropped
        assertEquals(Arrays.asList(upcoming), upcomingRow);
        assertEquals(Arrays.asList(past), pastRow);
    }

    @Test
    public void readOnlyPageIsLeftAlone() {
        MediaItem past = item("past", false, "2:13:45", "Channel • Streamed 2 days ago", 8_025_000);
        List<MediaItem> page = Arrays.asList(past); // fixed-size: remove() not supported

        LiveSection.removeStreams(page);

        assertEquals(1, page.size());
    }

    // ---------- Loading the section (fake feed pages) ----------

    @Test
    public void firstPageFillsAllRowsThenOnlyNewVideosFollow() throws Exception {
        FakeFeed feed = new FakeFeed(
                page(live("liveTop"), upload("u1"), past("p1"), upcoming("soon")),
                page(upload("u2"), past("p2")),
                page(live("liveDeep"))); // started hours ago: further down the feed
        List<List<MediaGroup>> sent = load(feed, false);

        assertEquals(4, sent.size());
        // after the first page: everything found so far
        assertEquals(Arrays.asList("Live now", "Upcoming", "Past live streams"), titles(sent.get(0)));
        // then only what each page added
        assertEquals(Arrays.asList("Past live streams"), titles(sent.get(1)));
        assertEquals(Arrays.asList("p2"), ids(sent.get(1).get(0)));
        assertEquals(Arrays.asList("Live now"), titles(sent.get(2)));
        assertEquals(Arrays.asList("liveDeep"), ids(sent.get(2).get(0)));
        // finally every row in full; only its last row is marked final
        List<MediaGroup> last = sent.get(3);
        assertEquals(Arrays.asList("liveTop", "liveDeep"), ids(last.get(0)));
        assertEquals(Arrays.asList("soon"), ids(last.get(1)));
        assertEquals(Arrays.asList("p1", "p2"), ids(last.get(2)));
        assertFalse(LiveSection.isFinalRow(last.get(0)));
        assertTrue(LiveSection.isFinalRow(last.get(2)));
        for (List<MediaGroup> rows : sent) {
            for (MediaGroup row : rows) {
                assertEquals(7, LiveSection.loadIdOf(row));
            }
        }
    }

    @Test
    public void quietReloadSendsLiveNowEarlyAndTheRestOnce() throws Exception {
        FakeFeed feed = new FakeFeed(page(live("l1"), past("p1")), page(past("p2")), page(live("l2")));
        List<List<MediaGroup>> sent = load(feed, true);

        assertEquals(2, sent.size());
        assertEquals(Arrays.asList("Live now"), titles(sent.get(0)));
        assertEquals(Arrays.asList("Live now", "Past live streams"), titles(sent.get(1)));
        assertEquals(Arrays.asList("l1", "l2"), ids(sent.get(1).get(0)));
    }

    @Test
    public void rowsAreInLiveOrderAndRanked() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1")), page(upcoming("u")), page(live("l1"))), false);

        List<MediaGroup> last = sent.get(sent.size() - 1);
        assertEquals(Arrays.asList("Live now", "Upcoming", "Past live streams"), titles(last));
        assertTrue(LiveSection.rankOf(last.get(0)) < LiveSection.rankOf(last.get(1)));
        assertTrue(LiveSection.rankOf(last.get(1)) < LiveSection.rankOf(last.get(2)));
    }

    @Test
    public void scansAllPagesEvenWithManyPastStreams() throws Exception {
        List<List<MediaItem>> pages = new ArrayList<>();
        for (int i = 0; i < LiveSection.FIRST_LOAD_MAX_PAGES - 1; i++) {
            List<MediaItem> items = new ArrayList<>();
            for (int j = 0; j < 40; j++) {
                items.add(past("p" + i + "_" + j));
            }
            pages.add(items);
        }
        pages.add(page(live("liveOnLastPage")));
        List<List<MediaGroup>> sent = load(new FakeFeed(pages), false);

        assertEquals(Arrays.asList("liveOnLastPage"), ids(rowOf(sent, "Live now")));
        assertEquals(40 * (LiveSection.FIRST_LOAD_MAX_PAGES - 1), rowOf(sent, "Past live streams").getMediaItems().size());
    }

    @Test
    public void duplicatesAcrossPagesAreDropped() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1")), page(past("p2")), page(upload("u"), past("p1"), past("p3"))), false);

        assertEquals(Arrays.asList("p1", "p2", "p3"), ids(rowOf(sent, "Past live streams")));
    }

    @Test
    public void onlyTheFinalRowsOfferLoadMore() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES + 2));
        List<List<MediaGroup>> sent = load(feed, false);

        for (int i = 0; i < sent.size() - 1; i++) {
            for (MediaGroup row : sent.get(i)) {
                assertNull("no load-more while reading (SmartTube's auto-continue)", row.getNextPageKey());
            }
        }
        assertNotNull(rowOf(sent, "Past live streams").getNextPageKey());
    }

    @Test
    public void leavingTheTabStopsReading() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES));
        List<List<MediaGroup>> sent = new ArrayList<>();
        boolean[] left = {false};
        List<LiveSection.LiveGroup> result = LiveSection.loadRows(feed, TITLES, 7, false, new LiveSection.RowsCallback() {
            @Override
            public void onRows(List<MediaGroup> rows) {
                sent.add(rows);
                left[0] = true; // the user moves on right after the first rows
            }

            @Override
            public boolean isCancelled() {
                return left[0];
            }
        });

        assertNull("not finished: nothing to remember", result);
        assertEquals(1, sent.size());
        assertEquals(2, feed.requests); // first page + the one in flight when the tab was left
    }

    @Test
    public void failingLaterPageKeepsWhatWasFound() throws Exception {
        FakeFeed feed = new FakeFeed(page(live("l1"), past("p1")), page(past("p2")), page(past("p3")));
        feed.failAt = 2; // third page fails
        List<List<MediaGroup>> sent = load(feed, false);

        List<MediaGroup> rows = sent.get(sent.size() - 1);
        assertEquals(Arrays.asList("Live now", "Past live streams"), titles(rows));
        assertEquals(Arrays.asList("p1", "p2"), ids(rows.get(1)));
        assertNotNull("can retry from the last good page", rows.get(1).getNextPageKey());
    }

    @Test(expected = java.io.IOException.class)
    public void failingFirstPageIsReported() throws Exception {
        FakeFeed feed = new FakeFeed(page(live("l1")));
        feed.failAt = 0;
        load(feed, false);
    }

    @Test
    public void endOfFeedOffersNoMore() throws Exception {
        List<List<MediaGroup>> sent = load(new FakeFeed(page(past("p1"))), false);

        assertNull(rowOf(sent, "Past live streams").getNextPageKey());
    }

    @Test
    public void loadMoreContinuesFromTheLastPage() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES + 2));
        MediaGroup first = rowOf(load(feed, false), "Past live streams");
        assertEquals(LiveSection.FIRST_LOAD_MAX_PAGES, first.getMediaItems().size());

        MediaGroup more = LiveSection.loadMorePast(feed, (LiveSection.LiveGroup) first);

        assertNotNull(more);
        assertEquals("Past live streams", more.getTitle());
        assertEquals(Arrays.asList("deep" + LiveSection.FIRST_LOAD_MAX_PAGES, "deep" + (LiveSection.FIRST_LOAD_MAX_PAGES + 1)), ids(more));
        assertNull("end of the feed", more.getNextPageKey());
        assertEquals("same load: added to the row", 7, LiveSection.loadIdOf(more));
        assertFalse(LiveSection.isFinalRow(more));
    }

    @Test
    public void loadMoreStopsAtItsTarget() throws Exception {
        List<List<MediaItem>> pages = new ArrayList<>(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES));
        for (int i = 0; i < 10; i++) {
            List<MediaItem> items = new ArrayList<>();
            for (int j = 0; j < 5; j++) items.add(past("more" + i + "_" + j));
            pages.add(items);
        }
        FakeFeed feed = new FakeFeed(pages);
        MediaGroup first = rowOf(load(feed, false), "Past live streams");
        int before = feed.requests;

        MediaGroup more = LiveSection.loadMorePast(feed, (LiveSection.LiveGroup) first);

        assertTrue(more.getMediaItems().size() >= LiveSection.MORE_TARGET);
        assertTrue("stops once it has enough", feed.requests - before <= (LiveSection.MORE_TARGET + 4) / 5);
        assertNotNull(more.getNextPageKey());
    }

    @Test
    public void loadMoreKeepsWhatItFoundWhenAPageFails() throws Exception {
        FakeFeed feed = new FakeFeed(pastPages(LiveSection.FIRST_LOAD_MAX_PAGES + 3));
        MediaGroup first = rowOf(load(feed, false), "Past live streams");
        feed.failAt = LiveSection.FIRST_LOAD_MAX_PAGES + 1;

        MediaGroup more = LiveSection.loadMorePast(feed, (LiveSection.LiveGroup) first);

        assertEquals(Arrays.asList("deep" + LiveSection.FIRST_LOAD_MAX_PAGES), ids(more));
        assertNotNull("retry from the last good page", more.getNextPageKey());
    }

    // ---------- Remembered result and updating the screen ----------

    @Test
    public void rememberedResult() {
        long now = 1_000_000_000L;
        LiveSection.Cache cache = new LiveSection.Cache("acc", now, new ArrayList<>());

        assertEquals(LiveSection.LOAD, LiveSection.planVisit(null, "acc", now));
        assertEquals("other account", LiveSection.LOAD, LiveSection.planVisit(cache, "other", now + 1000));
        assertEquals("flipping through the tabs", LiveSection.SHOW_CACHE_ONLY, LiveSection.planVisit(cache, "acc", now + 5_000));
        assertEquals("back from a stream", LiveSection.SHOW_CACHE_AND_RELOAD, LiveSection.planVisit(cache, "acc", now + 5 * 60_000));
        assertEquals("too old", LiveSection.LOAD, LiveSection.planVisit(cache, "acc", now + LiveSection.CACHE_SHOW_MAX_AGE_MS));
        assertEquals("clock changed", LiveSection.LOAD, LiveSection.planVisit(cache, "acc", now - 1));
    }

    @Test
    public void mergeKeepsAddsOrReplaces() {
        List<String> shown = Arrays.asList("a", "b");

        assertEquals("same load", LiveSection.MERGE_ADD, LiveSection.mergeAction(1, shown, 1, Arrays.asList("c")));
        assertEquals("nothing changed", LiveSection.MERGE_KEEP, LiveSection.mergeAction(1, shown, 2, Arrays.asList("a", "b")));
        assertEquals("only more", LiveSection.MERGE_ADD, LiveSection.mergeAction(1, shown, 2, Arrays.asList("a", "b", "c")));
        assertEquals("a stream ended", LiveSection.MERGE_REPLACE, LiveSection.mergeAction(1, shown, 2, Arrays.asList("a")));
        assertEquals("a new one on top", LiveSection.MERGE_REPLACE, LiveSection.mergeAction(1, shown, 2, Arrays.asList("x", "a", "b")));
    }

    private static final LiveSection.Titles TITLES = new LiveSection.Titles("Live now", "Upcoming", "Past live streams");

    private static List<List<MediaGroup>> load(FakeFeed feed, boolean quiet) throws Exception {
        List<List<MediaGroup>> sent = new ArrayList<>();
        LiveSection.loadRows(feed, TITLES, 7, quiet, new LiveSection.RowsCallback() {
            @Override
            public void onRows(List<MediaGroup> rows) {
                sent.add(new ArrayList<>(rows));
            }

            @Override
            public boolean isCancelled() {
                return false;
            }
        });
        return sent;
    }

    private static MediaGroup rowOf(List<List<MediaGroup>> sent, String title) {
        for (MediaGroup row : sent.get(sent.size() - 1)) {
            if (title.equals(row.getTitle())) return row;
        }
        throw new AssertionError("no row " + title);
    }

    private static List<String> titles(List<MediaGroup> rows) {
        List<String> titles = new ArrayList<>();
        for (MediaGroup row : rows) titles.add(row.getTitle());
        return titles;
    }

    private static List<String> ids(MediaGroup row) {
        List<String> ids = new ArrayList<>();
        for (MediaItem item : row.getMediaItems()) ids.add(item.getVideoId());
        return ids;
    }

    private static List<List<MediaItem>> pastPages(int count) {
        List<List<MediaItem>> pages = new ArrayList<>();
        for (int i = 0; i < count; i++) pages.add(page(past("deep" + i)));
        return pages;
    }

    private static List<MediaItem> page(MediaItem... items) {
        return new ArrayList<>(Arrays.asList(items));
    }

    private static MediaItem live(String id) { return item(id, true, "LIVE", "Channel • 1.2K watching", 0); }
    private static MediaItem upload(String id) { return item(id, false, "12:34", "Channel • 3K views • 2 hours ago", 754_000); }
    private static MediaItem past(String id) { return item(id, false, "2:13:45", "Channel • 12K views • Streamed 2 days ago", 8_025_000); }
    private static MediaItem upcoming(String id) { return item(id, false, "UPCOMING", "Channel • Scheduled for 11/30/26, 8:00 PM", 0); }

    /** Feed pages in order: every page but the last has a next-page key. failAt: index of the page whose load throws. */
    private static final class FakeFeed implements LiveSection.Feed {
        private final List<MediaGroup> mPages = new ArrayList<>();
        int failAt = -1;
        int requests;

        @SafeVarargs
        FakeFeed(List<MediaItem>... pages) {
            this(Arrays.asList(pages));
        }

        FakeFeed(List<List<MediaItem>> pages) {
            for (int i = 0; i < pages.size(); i++) {
                mPages.add(group(pages.get(i), i + 1 < pages.size() ? "key" + (i + 1) : null));
            }
        }

        @Override
        public MediaGroup first() throws Exception {
            return at(0);
        }

        @Override
        public MediaGroup next(MediaGroup page) throws Exception {
            int index = mPages.indexOf(page);
            return index == -1 ? null : at(index + 1);
        }

        private MediaGroup at(int index) throws Exception {
            requests++;
            if (index == failAt) throw new java.io.IOException("network");
            return index < mPages.size() ? mPages.get(index) : null;
        }

        private static MediaGroup group(List<MediaItem> items, String nextKey) {
            return (MediaGroup) Proxy.newProxyInstance(MediaGroup.class.getClassLoader(), new Class<?>[] {MediaGroup.class},
                    (proxy, method, args) -> {
                        switch (method.getName()) {
                            case "getMediaItems": return items;
                            case "getNextPageKey": return nextKey;
                            case "getType": return MediaGroup.TYPE_SUBSCRIPTIONS;
                            case "isEmpty": return items.isEmpty();
                            case "hashCode": return System.identityHashCode(proxy);
                            case "equals": return proxy == args[0];
                            case "toString": return "page " + items;
                        }
                        Class<?> type = method.getReturnType();
                        if (type == boolean.class) return false;
                        if (type == int.class) return 0;
                        return null;
                    });
        }
    }

    /** Minimal fake feed item. */
    private static MediaItem item(String videoId, boolean live, String badge, String info, long durationMs) {
        return (MediaItem) Proxy.newProxyInstance(MediaItem.class.getClassLoader(), new Class<?>[] {MediaItem.class},
                (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "getVideoId": return videoId;
                        case "isLive": return live;
                        case "getBadgeText": return badge;
                        case "getSecondTitle": return info;
                        case "getDurationMs": return durationMs;
                        case "toString": return videoId;
                        case "hashCode": return videoId.hashCode();
                        case "equals": return proxy == args[0];
                    }
                    Class<?> type = method.getReturnType();
                    if (type == boolean.class) return false;
                    if (type == int.class) return 0;
                    if (type == long.class) return 0L;
                    if (type == double.class) return 0.0;
                    return null;
                });
    }
}
