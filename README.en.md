# Diary · Version 1.0

[简体中文](README.md) · [日本語](README.ja.md) · **English**

Diary is a local Windows app for keeping a journal and tracking your money. Count cash, record transactions and write about your day on one screen. Add your own daily measures, such as steps or hours of sleep. Charts on the home page show how your balance changes and where your money goes each month.

## [↓ Download the latest release (Windows x64)](https://github.com/ApricotLemonTea/Simple-Diary/releases/latest)
<br>

[▶ Watch the demo](docs/Diary-v1.0-demo.mp4) (1 min 16 sec · MP4 · about 3 MB)

Follow a lunch purchase from entry to a year of balance history. The video uses sample data and Chinese captions, with no audio.

**Enter balances and transactions separately.** Enter the actual amount left in each account, then record what you spent or received. Diary compares the two. Adding an expense won't deduct it from your balance a second time.

[Getting started](#getting-started) · [Daily entries](#daily-entries) · [Checking your totals](#checking-your-totals) · [Home and charts](#home-and-charts) · [Finding past entries](#finding-past-entries) · [Settings](#settings) · [Backups and recovery](#backups-and-recovery)

## Getting started

Put the entire application folder somewhere you can write files and double-click **Diary.exe**. Keep the `ui` folder and all three DLLs alongside it. Diary requires 64-bit Windows, .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. Everyday use requires no internet connection, Node.js installation or database.

On first launch, Diary uses your system language if it is Chinese, Japanese or English. Other languages default to English. Change it under **Settings → More options → Language**. Your account names, categories, tags and journal text stay in the language you entered them in.

### Your first entry

1. Open **Settings → Accounts** and add the accounts you use. Under **Cash**, choose the banknote and coin denominations you carry.
2. Go to **Settings → Income and expenses**. Set categories such as salary to **Income** and the categories you want in your food total to **Food**.
3. Click **＋ Entry** in the upper right. Check the date, enter your actual account balances, then add transactions and a journal entry.
4. Press **Ctrl + S**. A message at the bottom confirms the date saved. Keep editing or click **Back** to return to the previous screen.

To check your totals on the first day, enter the previous day's closing balances first. Diary uses zero as the starting balance if there is no balance for the previous day.

## Daily entries

**＋ Entry** opens today by default. Click the date in the upper left to choose a date from 2000 through 2099, or use the arrows to move one day at a time. Selecting a date loads any entry already saved for it.

### Current balance

| Item | What to enter |
| --- | --- |
| Cash | Click the amount to open **Count cash**. Enter the number of notes or coins for each denomination, or use the plus and minus buttons. Confirm to update the total. |
| Accounts | Enter each account's balance for the day. A faint number shows the previous calendar day's value. Leave the field blank to use that value in calculations and when saving. Enter `0` to clear the balance. |
| Adjustments | Click the amount to enter individual adjustments. Positive values increase the balance and negative values reduce it. Diary saves adjustments by date, so today's changes leave earlier entries intact. |

On a new entry, an account stays blank if it has no balance for the previous day. Each adjustment carries over from that day or defaults to zero. To clear cash, choose **Clear all** in the counting window and confirm.

**Total**, **Daily net** and **Discrepancy** update as you type. Hover over ⓘ to see how each figure is calculated.

### Daily transactions

- Click **Add transaction** and enter a description, category, payment account and amount. Press Enter in the description to start a new line. Choose **Uncategorized** if you don't need a category.
- Under **Settings → Income and expenses → Transaction presets**, save a description, category, account and optional amount. Click **Add preset** on the entry screen to insert a saved transaction. Leave the preset amount blank if the cost varies.
- Type a number or start a calculation with `=`. For example, `=1200+350*2` gives `1900`. You can use addition, subtraction, multiplication, division, decimals and parentheses. Press Enter or leave the field to calculate. Diary saves only the result, rounded to at most two decimal places.
- Drag the handle at the start of a row to reorder it. Click the colored dot beside the amount to highlight the row or restore its default color. Save the entry to keep your changes.

### Other records and diary

Enter your own measurements under **Other records**. When creating an entry, leave a field blank to reuse the previous calendar day's value. If none exists, the field stays blank. You can clear a value when editing a saved entry.

Write about your day under **Diary**. Click a tag under **Available tags** to move it to **Selected tags**. Click it again to remove it. Check **Day off** to show the date and weekday in red in the diary list, just like weekends. Saving the day creates a diary entry even if the text is blank.

### Saving and going back

Click **Save entry** at the top or in the lower right, or press **Ctrl + S** when no dialog is open. Saving keeps your date and scroll position. **Back** returns to the screen you came from, even if you changed dates. Scroll down to reveal **Back to top** in the lower right.

## Checking your totals

**Enter expenses as positive numbers and income as negative numbers.** The **Transactions** list shows money coming in with a plus sign and money going out with a minus sign.

| Transaction | Enter in **Entry** | Shown in **Transactions** |
| --- | ---: | ---: |
| Spend ¥800 on lunch | `800` | −¥800 in red |
| Receive ¥2,000 | `-2000` | +¥2,000 in green |

**Daily net** is the day's total balance minus the previous calendar day's total balance. **Discrepancy** adds the amounts you entered for the day's transactions to the daily net, keeping their original signs.

For example, if your balance rises from ¥10,000 to ¥11,200, the daily net is +¥1,200. The two amounts above add up to ¥800 − ¥2,000 = −¥1,200. Together they give a discrepancy of zero.

| Discrepancy | What to check |
| --- | --- |
| Zero | The balance change matches the transactions. |
| Positive | Look for missing income, overstated expenses or a balance entered too high. |
| Negative | Look for missing expenses, overstated income or a balance entered too low. |

On **Home**, **Daily net** also uses the change in balances. **Net this month** uses all transactions for the month and shows income minus expenses. Missing balances or transactions can cause the figures to differ.

## Home and charts

### Quick access

| On Home | What you can do |
| --- | --- |
| Current balance | See the latest balance on or before today. Click to open the date shown, or today if no balance exists. |
| Food spending this month | Review food categories and their subcategories. Negative amounts such as refunds reduce the total. Click to see the matching transactions. |
| Net this month | See a surplus in green or a deficit in red. Click for all of this month's transactions. |
| Today | Check today's balance change and other records. Click **Add today's entry** or **Edit today's entry** to open today. |

### Balance chart

The default range covers 30 days ending on the latest recorded date. Choose 7, 30, 90 or 365 days, **All**, or **Custom** to set both dates.

| Range | How to read it | What a click does |
| --- | --- | --- |
| Up to 180 days | The line shows total balance and the bars show daily net. On missing days, the line carries forward the previous balance and no bar is drawn. | Opens that day's entry. |
| Over 180 days | Each candle represents a month. Green means an increase, red a decrease and a dash no change. Hover for the actual dates, opening and closing balances, high, low and change. | Opens the daily chart for the part of that month in view and sets **Monthly spending** to the same month. |

- **Zoom and pan.** Scroll up over a date to zoom in, down to zoom out. The shortest zoom range is seven days. Hold the left mouse button and drag right for earlier dates or left for later dates.
- **Choose a year.** The monthly chart lists only years with entries. The current year ends at the latest recorded date. A range of 180 days or less uses the daily chart.
- **Return to the monthly chart.** After clicking a candle, click **Back** beside the dates to restore the previous range. Panning, zooming, switching to **Monthly spending** or changing custom dates keeps this button available. Choosing another preset range removes it.

Filling gaps on the chart doesn't create entries. When checking totals, Diary still uses the immediately preceding calendar day.

### Monthly spending

Choose **Monthly spending** and use the month field or arrows. Subcategories roll up into their parent. Transactions without a category appear under **Uncategorized**.

**The category type determines what counts as spending. The amount determines whether to add or subtract.** Income categories and their children are excluded. All other amounts keep their original signs. For example, enter `3000` for a purchase and `-500` for a refund in the same shopping category. The category total is ¥2,500. Only categories with positive totals contribute to the ring chart percentages.

Click a segment or category name to see its transactions. Click the center for all non-income categories in the selected month, or the net figure on the right for all transactions that month.

## Finding past entries

Filter **Transactions**, **Diary** and **Other records** by year and month. Click any row or diary entry to edit that day.

- **Combine filters.** Any selected value within a filter can match. All active filters must match together. Select January and February plus one account to see that account's transactions for either month. Other menus update to show only choices with matching records. Use the top option to reset one filter or **Clear filters** to reset them all.
- **Arrange tables.** Drag headers to reorder columns and edges to resize them. Use **Columns** to hide or show columns and restore default widths. Headers stay visible as you scroll. Wide tables have a horizontal scrollbar at the bottom. Changing the table layout leaves the entry order unchanged.

### Transactions and credit card statements

Filter by category and payment account. The count and total reflect the filtered rows. Dates alternate between pale yellow and green, with the same color for all rows on one day. Custom highlights take priority. Hover over a description to read the full text.

1. Edit an account under **Settings → Accounts** and check **Credit card**.
2. Choose it as the payment account when entering a purchase. Open **Transactions** and filter by that account and the statement month.
3. Check off each matching item. Checking or unchecking saves immediately. Changing the amount or payment account clears the confirmation.

Only credit card rows have checkboxes. The column disappears when no credit card transactions match your filters.

### Diary

Filter by tag. Tags appear in the order set in Settings. Weekends and days off appear in red. Deleted tags remain available as filters while older diary entries still use them.

### Other records

Compare custom values across dates. For example, add steps and hours of sleep, then select a month to see each day's figures. Click a row to fill in or edit that day.

## Settings

| Section | Options |
| --- | --- |
| Accounts | Add, edit and reorder accounts or mark a credit card. Use the fixed **Cash** and **Adjustments** items to manage denominations and adjustment names. Enter actual values on the entry screen. |
| Income and expenses | Manage categories, subcategories, chart colors and transaction presets. |
| Diary | Add, rename, reorder, delete and color tags. |
| Other records | Choose the daily measurements and their order on the entry screen. |
| Balance chart | Set the **Total balance** and **Daily net** axes separately. Choose automatic scaling or enter limits. The upper limit must exceed the lower limit. |
| More options | Change language, create, restore or delete backups, or reset the app. |

Categories support one level of subcategories. Choose **Standard**, **Income** or **Food** for each parent. Children inherit its type and color. Entries and presets can use either level. Renaming a category also updates past transactions and presets. Move or delete its children before deleting a parent or making it a subcategory.

Drag an item to preview its new position. Release to save or press Esc to cancel. For categories, tags and transaction backgrounds, choose a preset color or enter a hex value such as `#79D4C5`.

Click **About** at the bottom right of the main Settings screen for the version and copyright.

## Backups and recovery

Open **Settings → More options**. **Backups include only saved data.** Save any entry you're editing first.

| Action | What happens |
| --- | --- |
| Data backup → Create backup | Creates a separate copy of the current settings and all saved months. The confirmation shows the full backup folder path. |
| Restore backup → Select version | Choose a version by date and confirm. Diary validates it, backs up your current data, then replaces all settings and records. Months missing from the chosen version are removed from the current data. |
| Delete backup → Select version | Select one or more versions. Confirm **Delete selected** to permanently remove those backups. Current entries stay intact. |
| Reset → Clear data | Deletes all current entries, restores default settings and selects the language from your system again. Existing backups remain. **Reset does not create an automatic backup.** |

If you restored the wrong version, open **Restore backup** again and choose the **Automatic backup before restore** created during that operation.

### File locations and moving to another computer

The `data` folder sits next to `Diary.exe`.

| Relative path | Contents |
| --- | --- |
| `data/settings.json` | Accounts, categories, presets, tags and interface preferences |
| `data/records/YYYY-MM.json` | Daily entries grouped by month |
| `data/backup/versions/` | Manual and automatic pre-restore backups |

Diary stores data as plain-text JSON. Keep these files private and avoid editing them while the app is running. To move to another computer, close Diary and copy the entire application folder, including `data`. Keep a separate copy of `data` on another drive so that a disk failure won't take both your entries and backups.

## License

Copyright © 2026 ApricotLemonTea

Diary is licensed under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only).

Third-party components retain their own licenses. See the [Microsoft license](licenses/Microsoft-LICENSE.txt), [Microsoft notices](licenses/Microsoft-NOTICE.txt) and [Vue license](licenses/Vue-LICENSE.txt).
