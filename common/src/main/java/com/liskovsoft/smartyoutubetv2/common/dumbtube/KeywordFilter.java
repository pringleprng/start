package com.liskovsoft.smartyoutubetv2.common.dumbtube;

import android.content.Context;

import androidx.annotation.Nullable;

import com.liskovsoft.mediaserviceinterfaces.data.MediaGroup;
import com.liskovsoft.sharedutils.helpers.MessageHelpers;
import com.liskovsoft.sharedutils.prefs.GlobalPreferences;
import com.liskovsoft.smartyoutubetv2.common.R;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.BrowseSection;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.Video;
import com.liskovsoft.smartyoutubetv2.common.app.models.data.VideoGroup;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.ui.OptionItem;
import com.liskovsoft.smartyoutubetv2.common.app.models.playback.ui.UiOptionItem;
import com.liskovsoft.smartyoutubetv2.common.app.presenters.AppDialogPresenter;
import com.liskovsoft.smartyoutubetv2.common.app.presenters.BrowsePresenter;
import com.liskovsoft.smartyoutubetv2.common.utils.SimpleEditDialog;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * [DumbTube] Blocked keywords: videos whose title (and, optionally, channel name) contains one of the
 * keywords are hidden from the sidebar sections: Home, Subscriptions, LIVE!, Shorts, Trending, Music, News,
 * Gaming, Sports, Movies, Live, Kids and Notifications. Not from Channels, Playlists, pinned channels or
 * playlists, History, My videos, channel pages, search or the player's suggestions.<br/>
 * Matching: case-insensitive, whole words or phrases ("cat" doesn't hide "education"); a keyword ending in
 * {@code *} also matches longer words ("game*" hides "games", "gameplay").<br/>
 * Same place as SmartTube's blocked channels: a video that matches is never added to the section's group,
 * so rows, grids, paging and Subscriptions autoplay all skip it.<br/><br/>
 * Upstream hook: VideoGroup.add(int, Video) -&gt; {@link #isHidden}.
 */
public final class KeywordFilter {
    private static final String KEY_KEYWORDS = "blocked_keywords"; // one per line
    private static final String KEY_MATCH_CHANNELS = "blocked_keywords_channels";
    /** Sidebar sections that are filtered (MediaGroup.TYPE_* section ids, plus LIVE!). */
    static final int[] FILTERED_SECTIONS = {
            MediaGroup.TYPE_HOME, MediaGroup.TYPE_SUBSCRIPTIONS, MediaGroup.TYPE_MUSIC, MediaGroup.TYPE_NEWS,
            MediaGroup.TYPE_GAMING, MediaGroup.TYPE_KIDS_HOME, MediaGroup.TYPE_TRENDING, MediaGroup.TYPE_SHORTS,
            MediaGroup.TYPE_NOTIFICATIONS, MediaGroup.TYPE_SPORTS, MediaGroup.TYPE_MOVIES, MediaGroup.TYPE_LIVE,
            LiveSection.SECTION_ID
    };
    private static volatile List<String> sKeywords; // normalized, loaded on first use
    /** One instance, so DumbTubePrefs keeps it once (any DumbTube change or a profile switch reloads). */
    private static final Runnable RELOAD = () -> sKeywords = null;
    private static volatile boolean sMatchChannels = true;
    private static boolean sChanged;

    private KeywordFilter() {
    }

    // ---------- Hook ----------

    /**
     * Hook (VideoGroup.add): true if the video must not be added to this group.
     */
    public static boolean isHidden(@Nullable VideoGroup group, @Nullable Video video) {
        if (group == null || video == null) {
            return false;
        }

        BrowseSection section = group.getSection();
        if (section == null || !isFilteredSection(section.getId())) {
            return false;
        }

        List<String> keywords = getKeywords(GlobalPreferences.context());
        if (keywords.isEmpty()) {
            return false;
        }

        return matchesAny(video.getTitle(), keywords)
                || (video.title != null && matchesAny(video.title, keywords)) // original title when DeArrow renamed it
                || (sMatchChannels && matchesAny(video.getAuthor(), keywords));
    }

    static boolean isFilteredSection(int sectionId) {
        for (int id : FILTERED_SECTIONS) {
            if (id == sectionId) {
                return true;
            }
        }
        return false;
    }

    // ---------- Matching ----------

    /**
     * Case-insensitive, whole words/phrases. A keyword edge that is a letter or digit must not continue into
     * another letter or digit in the text; "game*" drops that rule at the end. "#ad" / "c++" match as written.
     */
    static boolean matchesAny(@Nullable CharSequence text, List<String> keywords) {
        if (text == null || text.length() == 0) {
            return false;
        }

        String lower = normalize(text.toString());

        for (String keyword : keywords) {
            if (matches(lower, keyword)) {
                return true;
            }
        }

        return false;
    }

    private static boolean matches(String lowerText, String keyword) {
        boolean prefix = keyword.endsWith("*");
        String word = prefix ? keyword.substring(0, keyword.length() - 1) : keyword;

        if (word.isEmpty()) {
            return false;
        }

        boolean checkStart = Character.isLetterOrDigit(word.charAt(0));
        boolean checkEnd = !prefix && Character.isLetterOrDigit(word.charAt(word.length() - 1));

        for (int idx = lowerText.indexOf(word); idx != -1; idx = lowerText.indexOf(word, idx + 1)) {
            int end = idx + word.length();
            boolean startOk = !checkStart || idx == 0 || !Character.isLetterOrDigit(lowerText.charAt(idx - 1));
            boolean endOk = !checkEnd || end == lowerText.length() || !Character.isLetterOrDigit(lowerText.charAt(end));
            if (startOk && endOk) {
                return true;
            }
        }

        return false;
    }

    /**
     * What the user typed: commas or new lines between keywords. Trimmed, inner spaces collapsed, lower case,
     * no duplicates, a lone "*" dropped.
     */
    static List<String> parse(@Nullable String input) {
        Set<String> result = new LinkedHashSet<>();

        if (input != null) {
            for (String part : input.split("[,\\n]")) {
                String keyword = normalize(part);
                if (!keyword.isEmpty() && !keyword.equals("*")) {
                    result.add(keyword);
                }
            }
        }

        return new ArrayList<>(result);
    }

    private static String normalize(String text) {
        return text.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    // ---------- Storage ----------

    static List<String> getKeywords(@Nullable Context context) {
        List<String> keywords = sKeywords;

        if (keywords == null) {
            if (context == null) {
                return Collections.emptyList();
            }
            DumbTubePrefs.instance(context).addChangeListener(RELOAD);
            keywords = load(context);
        }

        return keywords;
    }

    private static List<String> load(Context context) {
        DumbTubePrefs prefs = DumbTubePrefs.instance(context);
        List<String> keywords = Collections.unmodifiableList(parse(prefs.getString(KEY_KEYWORDS, "")));
        sMatchChannels = prefs.getBoolean(KEY_MATCH_CHANNELS, true);
        sKeywords = keywords;
        return keywords;
    }

    private static void save(Context context, List<String> keywords) {
        StringBuilder value = new StringBuilder();
        for (String keyword : keywords) {
            if (value.length() > 0) {
                value.append('\n');
            }
            value.append(keyword);
        }
        DumbTubePrefs.instance(context).setString(KEY_KEYWORDS, value.toString());
        sKeywords = Collections.unmodifiableList(new ArrayList<>(keywords));
        sChanged = true;
    }

    static int add(Context context, String input) {
        List<String> keywords = new ArrayList<>(getKeywords(context));
        int added = 0;

        for (String keyword : parse(input)) {
            if (!keywords.contains(keyword)) {
                keywords.add(keyword);
                added++;
            }
        }

        if (added > 0) {
            save(context, keywords);
        }

        return added;
    }

    private static void setBlocked(Context context, String keyword, boolean blocked) {
        List<String> keywords = new ArrayList<>(getKeywords(context));
        boolean changed = blocked ? !keywords.contains(keyword) && keywords.add(keyword) : keywords.remove(keyword);

        if (changed) {
            save(context, keywords);
        }
    }

    // ---------- Settings ----------

    public static void appendSettings(Context context, AppDialogPresenter dialog) {
        List<String> keywords = getKeywords(context);

        dialog.appendSingleButton(UiOptionItem.from(
                context.getString(R.string.dumbtube_kw_add, keywords.size()),
                option -> {
                    dialog.closeDialog();
                    SimpleEditDialog.show(context,
                            context.getString(R.string.dumbtube_kw_title),
                            context.getString(R.string.dumbtube_kw_hint),
                            "",
                            value -> {
                                int added = add(context, value);
                                MessageHelpers.showMessage(context, context.getString(R.string.dumbtube_kw_added, added));
                                return true;
                            },
                            // back to DumbTube settings, now with the new keywords in the list
                            () -> DumbTubeSettingsPresenter.instance(context).show());
                }));

        if (!keywords.isEmpty()) {
            List<OptionItem> options = new ArrayList<>();
            for (String keyword : keywords) {
                options.add(UiOptionItem.from(keyword, option -> setBlocked(context, keyword, option.isSelected()), true));
            }
            dialog.appendCheckedCategory(context.getString(R.string.dumbtube_kw_list, keywords.size()), options);
        }

        dialog.appendSingleSwitch(UiOptionItem.from(context.getString(R.string.dumbtube_kw_channels),
                option -> {
                    DumbTubePrefs.instance(context).setBoolean(KEY_MATCH_CHANNELS, option.isSelected());
                    sMatchChannels = option.isSelected();
                    sChanged = true;
                },
                sMatchChannels));
    }

    /**
     * Called when the DumbTube settings dialog closes: reload the section on screen if keywords changed.
     */
    public static void onSettingsClosed(Context context) {
        if (sChanged) {
            sChanged = false;
            BrowsePresenter.instance(context).refresh(false);
        }
    }
}
