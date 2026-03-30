public class LeadScoreChangeHandler {
    public static void sendNotification(List<Lead> newLeads, Map<Id, Lead> oldMap) {
        List<Messaging.SingleEmailMessage> emails = new List<Messaging.SingleEmailMessage>();

        for (Lead l : newLeads) {
            Lead oldLead = oldMap.get(l.Id);
            if (l.Lead_Score__c != oldLead.Lead_Score__c) {
                Messaging.SingleEmailMessage mail = new Messaging.SingleEmailMessage();
                mail.setToAddresses(new String[]{'maxim.solovyov@gmail.com'});
                mail.setSubject('Lead Score Changed: ' + l.FirstName + ' ' + l.LastName);

                String body = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">'
                    + '<div style="background:#1a1d27;color:#fff;padding:24px;border-radius:12px 12px 0 0;">'
                    + '<h2 style="margin:0;font-size:20px;">Lead Score Changed</h2>'
                    + '</div>'
                    + '<div style="background:#f8f9fa;padding:24px;border:1px solid #e0e0e0;">'
                    + '<table style="width:100%;border-collapse:collapse;">'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;width:140px;">Lead</td>'
                    + '<td style="padding:8px 12px;">' + String.valueOf(l.FirstName) + ' ' + String.valueOf(l.LastName) + '</td></tr>'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;">Company</td>'
                    + '<td style="padding:8px 12px;">' + String.valueOf(l.Company) + '</td></tr>'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;">Old Score</td>'
                    + '<td style="padding:8px 12px;"><span style="background:#ef4444;color:#fff;padding:4px 12px;border-radius:20px;font-weight:bold;">'
                    + (oldLead.Lead_Score__c != null ? String.valueOf(oldLead.Lead_Score__c) : 'None') + '</span></td></tr>'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;">New Score</td>'
                    + '<td style="padding:8px 12px;"><span style="background:#22c55e;color:#fff;padding:4px 12px;border-radius:20px;font-weight:bold;">'
                    + (l.Lead_Score__c != null ? String.valueOf(l.Lead_Score__c) : 'None') + '</span></td></tr>'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;">Changed By</td>'
                    + '<td style="padding:8px 12px;">' + UserInfo.getName() + '</td></tr>'
                    + '<tr><td style="padding:8px 12px;font-weight:bold;color:#666;">Changed At</td>'
                    + '<td style="padding:8px 12px;">' + Datetime.now().format('yyyy-MM-dd HH:mm:ss z') + '</td></tr>'
                    + '</table>'
                    + '</div>'
                    + '<div style="background:#1a1d27;color:#888;padding:16px;text-align:center;border-radius:0 0 12px 12px;font-size:12px;">'
                    + 'Salesforce Lead Score Notification'
                    + '</div></div>';

                mail.setHtmlBody(body);
                mail.setSaveAsActivity(false);
                emails.add(mail);
            }
        }

        if (!emails.isEmpty()) {
            Messaging.sendEmail(emails);
        }
    }
}