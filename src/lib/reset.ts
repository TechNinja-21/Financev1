/**
 * Reset utility to clear all app data and IndexedDB
 * Use this when you need to start fresh (e.g., lost login credentials)
 */
import { db } from "./db";

export async function resetAllData(): Promise<void> {
  try {
    // Clear all IndexedDB tables
    await db.users.clear();
    await db.session.clear();
    await db.invoices.clear();
    await db.files.clear();
    await db.payment_tracker.clear();
    await db.payment_advice.clear();
    await db.audit.clear();
    await db.counters.clear();
    await db.studies.clear();
    await db.sites.clear();
    await db.vendors.clear();
    await db.study_budgets.clear();
    await db.budget_line_items.clear();
    await db.cra_visits.clear();
    await db.expected_invoices.clear();
    await db.cra_notifications.clear();
    await db.invoice_matching.clear();

    // Clear localStorage
    localStorage.clear();

    // Clear sessionStorage
    sessionStorage.clear();

    console.log("✅ All data has been reset successfully");
  } catch (error) {
    console.error("❌ Error resetting data:", error);
    throw new Error(
      `Failed to reset data: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function resetDataAndReload(): Promise<void> {
  await resetAllData();
  // Reload the page to go back to setup
  window.location.href = "/";
}
