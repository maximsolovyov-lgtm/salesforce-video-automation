trigger LeadScoreChangeTrigger on Lead (after update) {
    LeadScoreChangeHandler.sendNotification(Trigger.new, Trigger.oldMap);
}