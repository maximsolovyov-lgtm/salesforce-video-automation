@isTest
private class LeadScoreChangeHandlerTest {
    @isTest
    static void testScoreChange() {
        Lead l = new Lead(
            FirstName = 'Test',
            LastName = 'User',
            Company = 'Test Corp',
            Lead_Score__c = '1'
        );
        insert l;

        Test.startTest();
        l.Lead_Score__c = '5';
        update l;
        Test.stopTest();

        System.assertEquals('5', [SELECT Lead_Score__c FROM Lead WHERE Id = :l.Id].Lead_Score__c);
    }

    @isTest
    static void testNoScoreChange() {
        Lead l = new Lead(
            FirstName = 'Test',
            LastName = 'NoChange',
            Company = 'Test Corp',
            Lead_Score__c = '3'
        );
        insert l;

        Test.startTest();
        l.Company = 'Updated Corp';
        update l;
        Test.stopTest();

        System.assertEquals('3', [SELECT Lead_Score__c FROM Lead WHERE Id = :l.Id].Lead_Score__c);
    }
}