import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import i18n, { initializeLanguage } from "@/i18n/i18n";
import { initializeRuntimeConfig } from "@/lib/runtime-config";
import { supabase } from "@/lib/supabase";
import { bankApi } from "./bank-api";
import { noticeTexts } from "./bank-rules";
import { requestBankPlace } from "./open-request";

/**
 * The phone asks SpendWise for news from time to time and writes the
 * notification itself, so amounts never pass through a notification service.
 */
const taskName = "spendwise-bank-notices";
const channelId = "bank";
/** Android may run it later than this, to save battery. */
const minutesBetweenChecks = 30;

async function announceNews() {
  await Promise.allSettled([initializeLanguage(), initializeRuntimeConfig()]);
  const { data } = (await supabase?.auth.getSession()) ?? {};
  const token = data?.session?.access_token;
  // Asking marks the news as announced, so only when it can be shown.
  if (!token || !(await Notifications.getPermissionsAsync()).granted) return;
  const notice = await bankApi.takeNotice(token);
  for (const { title, body, opens } of noticeTexts(
    notice,
    i18n.t,
    i18n.language,
  ))
    await Notifications.scheduleNotificationAsync({
      // One at a time: a newer one takes the place of the one before.
      identifier: `bank-${opens}`,
      content: { title, body, data: { opens } },
      trigger: { channelId },
    });
}

// At the top level, because Android also runs it without opening the app.
TaskManager.defineTask(taskName, async () => {
  try {
    await announceNews();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks for permission when it is needed. False when the phone blocks them. */
export async function askForNotices() {
  try {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: i18n.t("bank.notice.channel"),
      importance: AndroidImportance.DEFAULT,
      // On the lock screen, only that there is something.
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    });
    const { granted } = await Notifications.requestPermissionsAsync();
    if (granted)
      await BackgroundTask.registerTaskAsync(taskName, {
        minimumInterval: minutesBetweenChecks,
      });
    return granted;
  } catch {
    return false;
  }
}

function open(response: Notifications.NotificationResponse | null) {
  const opens = response?.notification.request.content.data?.opens;
  if (opens !== "list" && opens !== "profile") return;
  requestBankPlace(opens);
  Notifications.clearLastNotificationResponse();
}

/** Opens what a tapped notification is about, also when it starts the app. */
export function startBankNotices() {
  open(Notifications.getLastNotificationResponse());
  const subscription =
    Notifications.addNotificationResponseReceivedListener(open);
  return () => subscription.remove();
}
