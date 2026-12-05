"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import PermissionGuard from "@/app/components/admin/PermissionGuard";
import LeadTable from "@/app/components/admin/lead/LeadTable";

export default function LeadListPage() {
  const [leads, setLeads] = useState<any[]>([]);
  const [metaLeads, setMetaLeads] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [leadCount, setLeadCount] = useState(0);

  useEffect(() => {
    const loadData = async () => {
      try {
        // LOAD ONLINE LEADS
        let allLeads: any[] = [];
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .from("leads")
            .select("*")
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, from + 999);

          if (error) throw error;

          allLeads = [...allLeads, ...(data || [])];

          if (!data || data.length < 1000) break;
          from += 1000;
        }

        // LOAD META LEADS
        let allMetaLeads: any[] = [];
        let metaFrom = 0;

        while (true) {
          const { data, error } = await supabase
            .from("meta_leads")
            .select("*")
            .order("created_time", { ascending: false })
            .range(metaFrom, metaFrom + 999);

          if (error) throw error;

          allMetaLeads = [...allMetaLeads, ...(data || [])];

          if (!data || data.length < 1000) break;
          metaFrom += 1000;
        }

        // LOAD RECEIPTS
        let allReceipts: any[] = [];
        let receiptFrom = 0;

        while (true) {
          const { data, error } = await supabase
            .from("receipts")
            .select("student_name,amount")
            .range(receiptFrom, receiptFrom + 999);

          if (error) throw error;

          allReceipts = [...allReceipts, ...(data || [])];

          if (!data || data.length < 1000) break;
          receiptFrom += 1000;
        }

        setLeads(allLeads);
        setMetaLeads(allMetaLeads);
        setReceipts(allReceipts);
        setLeadCount(allLeads.length + allMetaLeads.length);
      } catch (error) {
        console.error("Lead data loading error:", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  if (loading) {
    return <div className="p-6">Loading Leads...</div>;
  }

  return (
    <PermissionGuard page="Lead List">
      <div className="w-full bg-white px-6 py-0">
        <LeadTable
          leads={leads}
          metaLeads={metaLeads}
          receipts={receipts}
          setLeadCount={setLeadCount}
        />
      </div>
    </PermissionGuard>
  );
}