package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import android.content.Context;

import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;
import com.liskovsoft.mediaserviceinterfaces.data.MediaItem;
import com.liskovsoft.sharedutils.prefs.GlobalPreferences;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.BrowseSection;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.Video;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.VideoGroup;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;

/**
 * [DumbTube] Blocked keywords through SmartTube's real VideoGroup: what a tab ends up showing. Robolectric.
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class KeywordFilterFlowTest {
    private Context mContext;

    @Before
    public void setUp() {
        mContext = RuntimeEnvironment.application;
        GlobalPreferences.instance(mContext);
        KeywordFilter.add(mContext, "spoiler, minecraft, game*");
    }

    @Test
    public void homeAndSubscriptionsHideMatches() {
        for (int tab : new int[] {MediaGroup.TYPE_HOME, MediaGroup.TYPE_SUBSCRIPTIONS, LiveSection.SECTION_ID}) {
            VideoGroup group = load(tab,
                    item("a", "Cooking pasta", "Chef John"),
                    item("b", "Huge SPOILER ahead", "Movie Talk"),
                    item("c", "Minecraft survival #12", "Builder"),
                    item("d", "Top 10 games of 2026", "GameSpot"),
                    item("e", "Endgame theories", "Film Theory"));

            assertEquals("tab " + tab, Arrays.asList("a", "e"), ids(group));
        }
    }

    @Test
    public void channelNamesToo() {
        VideoGroup group = load(MediaGroup.TYPE_HOME,
                item("a", "Weekly news", "Minecraft Official"),
                item("b", "Weekly news", "Other channel"));

        assertEquals(Arrays.asList("b"), ids(group));
    }

    @Test
    public void channelsAndPlaylistsTabsAreUntouched() {
        for (int tab : new int[] {MediaGroup.TYPE_CHANNEL_UPLOADS, MediaGroup.TYPE_USER_PLAYLISTS, MediaGroup.TYPE_HISTORY}) {
            VideoGroup group = load(tab, item("a", "Minecraft survival #12", "Builder"), item("b", "Cooking", "Chef"));

            assertEquals("tab " + tab, Arrays.asList("a", "b"), ids(group));
        }
    }

    @Test
    public void playerSuggestionsAreUntouched() {
        VideoGroup suggestions = VideoGroup.from(group(item("a", "Minecraft survival #12", "Builder")));

        assertEquals(Arrays.asList("a"), ids(suggestions));
    }

    private static VideoGroup load(int tab, MediaItem... items) {
        BrowseSection section = new BrowseSection(tab, "tab", BrowseSection.TYPE_GRID, 0);
        return VideoGroup.from(group(items), section, 0);
    }

    private static List<String> ids(VideoGroup group) {
        List<String> ids = new ArrayList<>();
        for (Video video : group.getVideos()) ids.add(video.videoId);
        return ids;
    }

    private static MediaGroup group(MediaItem... items) {
        Map<String, Object> values = new HashMap<>();
        values.put("getMediaItems", new ArrayList<>(Arrays.asList(items)));
        values.put("getType", MediaGroup.TYPE_HOME);
        return proxy(MediaGroup.class, values);
    }

    private static MediaItem item(String videoId, String title, String channel) {
        Map<String, Object> values = new HashMap<>();
        values.put("getVideoId", videoId);
        values.put("getTitle", title);
        values.put("getAuthor", channel);
        values.put("getSecondTitle", channel + " • 1K views • 2 hours ago");
        return proxy(MediaItem.class, values);
    }

    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> type, Map<String, Object> values) {
        return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, (proxy, method, args) -> {
            if (values.containsKey(method.getName())) return values.get(method.getName());
            if (method.getName().equals("hashCode")) return System.identityHashCode(proxy);
            if (method.getName().equals("equals")) return proxy == args[0];
            Class<?> r = method.getReturnType();
            if (r == boolean.class) return false;
            if (r == int.class) return 0;
            if (r == long.class) return 0L;
            if (r == float.class) return 0f;
            if (r == double.class) return 0d;
            return null;
        });
    }
}
