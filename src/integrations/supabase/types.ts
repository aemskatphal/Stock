export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: string
          org: Database["public"]["Enums"]["org_dept"] | null
          target: string | null
          user_email: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          org?: Database["public"]["Enums"]["org_dept"] | null
          target?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          org?: Database["public"]["Enums"]["org_dept"] | null
          target?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          org?: Database["public"]["Enums"]["org_dept"]
        }
        Relationships: []
      }
      departments: {
        Row: {
          created_at: string
          id: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          org?: Database["public"]["Enums"]["org_dept"]
        }
        Relationships: []
      }
      items: {
        Row: {
          bill_name: string | null
          bill_number: string | null
          bill_url: string | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          logbook_number: number | null
          manual_date: string | null
          min_quantity: number
          name: string
          org: Database["public"]["Enums"]["org_dept"]
          quantity: number
          supplier: string | null
          unit: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          bill_name?: string | null
          bill_number?: string | null
          bill_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          logbook_number?: number | null
          manual_date?: string | null
          min_quantity?: number
          name: string
          org: Database["public"]["Enums"]["org_dept"]
          quantity?: number
          supplier?: string | null
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bill_name?: string | null
          bill_number?: string | null
          bill_url?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          logbook_number?: number | null
          manual_date?: string | null
          min_quantity?: number
          name?: string
          org?: Database["public"]["Enums"]["org_dept"]
          quantity?: number
          supplier?: string | null
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      material_requests: {
        Row: {
          created_at: string
          department: string | null
          description: string | null
          fulfilled_txn_id: string | null
          id: string
          item_id: string | null
          item_name_freeform: string | null
          org: Database["public"]["Enums"]["org_dept"]
          person_name: string
          purpose: string | null
          quantity: number
          status: string
        }
        Insert: {
          created_at?: string
          department?: string | null
          description?: string | null
          fulfilled_txn_id?: string | null
          id?: string
          item_id?: string | null
          item_name_freeform?: string | null
          org: Database["public"]["Enums"]["org_dept"]
          person_name: string
          purpose?: string | null
          quantity: number
          status?: string
        }
        Update: {
          created_at?: string
          department?: string | null
          description?: string | null
          fulfilled_txn_id?: string | null
          id?: string
          item_id?: string | null
          item_name_freeform?: string | null
          org?: Database["public"]["Enums"]["org_dept"]
          person_name?: string
          purpose?: string | null
          quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_requests_fulfilled_txn_id_fkey"
            columns: ["fulfilled_txn_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_requests_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          budget_price: number | null
          category: string | null
          created_at: string
          created_by: string | null
          id: string
          item_name: string
          notes: string | null
          order_date: string
          org: Database["public"]["Enums"]["org_dept"]
          quantity: number
          status: string
          supplier: string | null
          updated_at: string
        }
        Insert: {
          budget_price?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_name: string
          notes?: string | null
          order_date?: string
          org: Database["public"]["Enums"]["org_dept"]
          quantity: number
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Update: {
          budget_price?: number | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          item_name?: string
          notes?: string | null
          order_date?: string
          org?: Database["public"]["Enums"]["org_dept"]
          quantity?: number
          status?: string
          supplier?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          assigned_org: Database["public"]["Enums"]["org_dept"] | null
          assigned_orgs: Database["public"]["Enums"]["org_dept"][] | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          module_permissions: Json
        }
        Insert: {
          assigned_org?: Database["public"]["Enums"]["org_dept"] | null
          assigned_orgs?: Database["public"]["Enums"]["org_dept"][] | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          module_permissions?: Json
        }
        Update: {
          assigned_org?: Database["public"]["Enums"]["org_dept"] | null
          assigned_orgs?: Database["public"]["Enums"]["org_dept"][] | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          module_permissions?: Json
        }
        Relationships: []
      }
      purchases: {
        Row: {
          bill_name: string | null
          bill_number: string | null
          bill_url: string | null
          created_at: string
          created_by: string | null
          dsr_number: string | null
          id: string
          item_id: string
          org: Database["public"]["Enums"]["org_dept"]
          purchase_date: string
          purchase_price: number | null
          quantity: number
          remarks: string | null
          supplier: string | null
          unit: string | null
        }
        Insert: {
          bill_name?: string | null
          bill_number?: string | null
          bill_url?: string | null
          created_at?: string
          created_by?: string | null
          dsr_number?: string | null
          id?: string
          item_id: string
          org: Database["public"]["Enums"]["org_dept"]
          purchase_date?: string
          purchase_price?: number | null
          quantity: number
          remarks?: string | null
          supplier?: string | null
          unit?: string | null
        }
        Update: {
          bill_name?: string | null
          bill_number?: string | null
          bill_url?: string | null
          created_at?: string
          created_by?: string | null
          dsr_number?: string | null
          id?: string
          item_id?: string
          org?: Database["public"]["Enums"]["org_dept"]
          purchase_date?: string
          purchase_price?: number | null
          quantity?: number
          remarks?: string | null
          supplier?: string | null
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchases_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      returns: {
        Row: {
          created_at: string
          id: string
          item_id: string
          note: string | null
          org: Database["public"]["Enums"]["org_dept"]
          quantity: number
          return_number: string
          returned_by: string
          txn_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          item_id: string
          note?: string | null
          org: Database["public"]["Enums"]["org_dept"]
          quantity: number
          return_number: string
          returned_by: string
          txn_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_id?: string
          note?: string | null
          org?: Database["public"]["Enums"]["org_dept"]
          quantity?: number
          return_number?: string
          returned_by?: string
          txn_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "returns_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_txn_id_fkey"
            columns: ["txn_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          created_at: string
          department: string | null
          description: string | null
          id: string
          indent_number: string | null
          issued_by: string
          item_id: string
          manual_date: string | null
          org: Database["public"]["Enums"]["org_dept"]
          person_name: string
          purpose: string | null
          quantity: number
          txn_number: string
        }
        Insert: {
          created_at?: string
          department?: string | null
          description?: string | null
          id?: string
          indent_number?: string | null
          issued_by: string
          item_id: string
          manual_date?: string | null
          org: Database["public"]["Enums"]["org_dept"]
          person_name: string
          purpose?: string | null
          quantity: number
          txn_number: string
        }
        Update: {
          created_at?: string
          department?: string | null
          description?: string | null
          id?: string
          indent_number?: string | null
          issued_by?: string
          item_id?: string
          manual_date?: string | null
          org?: Database["public"]["Enums"]["org_dept"]
          person_name?: string
          purpose?: string | null
          quantity?: number
          txn_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          allow_decimal: boolean
          created_at: string
          id: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Insert: {
          allow_decimal?: boolean
          created_at?: string
          id?: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Update: {
          allow_decimal?: boolean
          created_at?: string
          id?: string
          name?: string
          org?: Database["public"]["Enums"]["org_dept"]
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          org: Database["public"]["Enums"]["org_dept"]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          org?: Database["public"]["Enums"]["org_dept"]
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_access_org: {
        Args: { _org: Database["public"]["Enums"]["org_dept"] }
        Returns: boolean
      }
      dashboard_stats: {
        Args: { _org: Database["public"]["Enums"]["org_dept"] }
        Returns: Json
      }
      delete_transaction: { Args: { _txn_id: string }; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      my_org: { Args: never; Returns: Database["public"]["Enums"]["org_dept"] }
    }
    Enums: {
      app_role: "admin" | "user"
      org_dept: "sanstha" | "pharmacy" | "school"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      org_dept: ["sanstha", "pharmacy", "school"],
    },
  },
} as const
