export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          session_id: string
          structured_data: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          session_id: string
          structured_data?: Json | null
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          session_id?: string
          structured_data?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_session_id_fkey"
            columns: ["session_id"]
            referencedRelation: "chat_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_sessions: {
        Row: {
          created_at: string
          id: string
          task_type: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          task_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          task_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_sessions_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_sessions_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fund_conversions: {
        Row: {
          confirm_date: string
          confirm_nav: number | null
          created_at: string
          fee: number
          from_code: string
          from_name: string
          from_shares: number
          id: string
          note: string
          to_code: string
          to_name: string
          to_shares: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirm_date: string
          confirm_nav?: number | null
          created_at?: string
          fee?: number
          from_code: string
          from_name: string
          from_shares: number
          id?: string
          note?: string
          to_code: string
          to_name: string
          to_shares?: number | null
          user_id?: string
        }
        Update: {
          confirm_date?: string
          confirm_nav?: number | null
          created_at?: string
          fee?: number
          from_code?: string
          from_name?: string
          from_shares?: number
          id?: string
          note?: string
          to_code?: string
          to_name?: string
          to_shares?: number | null
          user_id?: string
        }
        Relationships: []
      }
      fx_rates: {
        Row: {
          from_currency: string
          pair: string
          rate: number
          to_currency: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          from_currency: string
          pair: string
          rate?: number
          to_currency: string
          updated_at?: string
        }
        Update: {
          from_currency?: string
          pair?: string
          rate?: number
          to_currency?: string
          updated_at?: string
        }
        Relationships: []
      }
      holdings: {
        Row: {
          cost_price: number
          created_at: string
          currency: string
          id: string
          is_delayed: boolean
          last_price: number
          last_price_updated_at: string
          market: string
          name: string
          notes: string | null
          opened_at: string | null
          sector: string
          shares: number
          symbol: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost_price: number
          created_at?: string
          currency?: string
          id?: string
          is_delayed?: boolean
          last_price?: number
          last_price_updated_at?: string
          market: string
          name: string
          notes?: string | null
          opened_at?: string | null
          sector?: string
          shares: number
          symbol: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          cost_price?: number
          created_at?: string
          currency?: string
          id?: string
          is_delayed?: boolean
          last_price?: number
          last_price_updated_at?: string
          market?: string
          name?: string
          notes?: string | null
          opened_at?: string | null
          sector?: string
          shares?: number
          symbol?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "holdings_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holdings_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      market_news: {
        Row: {
          content: string | null
          id: string
          impact_analysis: string | null
          market: string
          published_at: string
          related_symbols: string[] | null
          sentiment: string
          source: string
          summary: string
          title: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          id?: string
          impact_analysis?: string | null
          market?: string
          published_at?: string
          related_symbols?: string[] | null
          sentiment?: string
          source: string
          summary: string
          title: string
        }
        Update: {
          content?: string | null
          id?: string
          impact_analysis?: string | null
          market?: string
          published_at?: string
          related_symbols?: string[] | null
          sentiment?: string
          source?: string
          summary?: string
          title?: string
        }
        Relationships: []
      }
      market_quotes_cache: {
        Row: {
          change_amount: number
          change_percent: number
          currency: string
          data_source: string
          delay_description: string | null
          high_price: number
          is_delayed: boolean
          low_price: number
          market: string
          market_cap: number | null
          name: string
          open_price: number
          pb_ratio: number | null
          pe_ratio: number | null
          prev_close: number
          price: number
          status: string
          symbol: string
          turnover: number
          updated_at: string
          volume: number
        }
        ComputedFields: never
        Insert: {
          change_amount?: number
          change_percent?: number
          currency?: string
          data_source?: string
          delay_description?: string | null
          high_price?: number
          is_delayed?: boolean
          low_price?: number
          market: string
          market_cap?: number | null
          name: string
          open_price?: number
          pb_ratio?: number | null
          pe_ratio?: number | null
          prev_close?: number
          price?: number
          status?: string
          symbol: string
          turnover?: number
          updated_at?: string
          volume?: number
        }
        Update: {
          change_amount?: number
          change_percent?: number
          currency?: string
          data_source?: string
          delay_description?: string | null
          high_price?: number
          is_delayed?: boolean
          low_price?: number
          market?: string
          market_cap?: number | null
          name?: string
          open_price?: number
          pb_ratio?: number | null
          pe_ratio?: number | null
          prev_close?: number
          price?: number
          status?: string
          symbol?: string
          turnover?: number
          updated_at?: string
          volume?: number
        }
        Relationships: []
      }
      portfolio_diagnostics: {
        Row: {
          concentration_analysis: string
          created_at: string
          id: string
          market_distribution: NonNullable<Json>
          recommendations: string
          risk_assessment: string
          sector_distribution: NonNullable<Json>
          title: string
          uncomputable_metrics: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concentration_analysis?: string
          created_at?: string
          id?: string
          market_distribution?: NonNullable<Json>
          recommendations?: string
          risk_assessment?: string
          sector_distribution?: NonNullable<Json>
          title?: string
          uncomputable_metrics?: string
          user_id?: string
        }
        Update: {
          concentration_analysis?: string
          created_at?: string
          id?: string
          market_distribution?: NonNullable<Json>
          recommendations?: string
          risk_assessment?: string
          sector_distribution?: NonNullable<Json>
          title?: string
          uncomputable_metrics?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_diagnostics_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portfolio_diagnostics_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          base_currency: string
          created_at: string
          email: string | null
          id: string
          investment_experience: string | null
          investment_goal: string | null
          investment_horizon: string | null
          investment_preference: string
          investment_style: string | null
          liquidity_need: string | null
          max_drawdown: number | null
          phone: string | null
          preferred_assets: string | null
          profile_updated_at: string | null
          risk_tolerance: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_currency?: string
          created_at?: string
          email?: string | null
          id: string
          investment_experience?: string | null
          investment_goal?: string | null
          investment_horizon?: string | null
          investment_preference?: string
          investment_style?: string | null
          liquidity_need?: string | null
          max_drawdown?: number | null
          phone?: string | null
          preferred_assets?: string | null
          profile_updated_at?: string | null
          risk_tolerance?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          base_currency?: string
          created_at?: string
          email?: string | null
          id?: string
          investment_experience?: string | null
          investment_goal?: string | null
          investment_horizon?: string | null
          investment_preference?: string
          investment_style?: string | null
          liquidity_need?: string | null
          max_drawdown?: number | null
          phone?: string | null
          preferred_assets?: string | null
          profile_updated_at?: string | null
          risk_tolerance?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      research_reports: {
        Row: {
          ai_conclusion: string
          business_and_financial: string
          content: Json | null
          core_facts: string
          created_at: string
          data_source: string
          data_updated_at: string
          id: string
          main_risks: string
          relevant_news: string
          report_type: string
          target_name: string
          target_symbol: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_conclusion?: string
          business_and_financial?: string
          content?: Json | null
          core_facts?: string
          created_at?: string
          data_source?: string
          data_updated_at?: string
          id?: string
          main_risks?: string
          relevant_news?: string
          report_type?: string
          target_name?: string
          target_symbol?: string
          title: string
          user_id?: string
        }
        Update: {
          ai_conclusion?: string
          business_and_financial?: string
          content?: Json | null
          core_facts?: string
          created_at?: string
          data_source?: string
          data_updated_at?: string
          id?: string
          main_risks?: string
          relevant_news?: string
          report_type?: string
          target_name?: string
          target_symbol?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_reports_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_reports_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sip_plans: {
        Row: {
          amount: number
          created_at: string
          execute_day: number | null
          frequency: string
          fund_code: string
          fund_name: string
          id: string
          last_executed: string | null
          note: string
          start_date: string
          status: string
          total_invested: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          execute_day?: number | null
          frequency: string
          fund_code: string
          fund_name: string
          id?: string
          last_executed?: string | null
          note?: string
          start_date?: string
          status?: string
          total_invested?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          amount?: number
          created_at?: string
          execute_day?: number | null
          frequency?: string
          fund_code?: string
          fund_name?: string
          id?: string
          last_executed?: string | null
          note?: string
          start_date?: string
          status?: string
          total_invested?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          asset_code: string
          asset_name: string
          asset_type: string
          created_at: string
          fee: number
          id: string
          note: string
          operation: string
          price: number | null
          quantity: number | null
          related_id: string | null
          trade_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          asset_code: string
          asset_name: string
          asset_type: string
          created_at?: string
          fee?: number
          id?: string
          note?: string
          operation: string
          price?: number | null
          quantity?: number | null
          related_id?: string | null
          trade_date: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          amount?: number
          asset_code?: string
          asset_name?: string
          asset_type?: string
          created_at?: string
          fee?: number
          id?: string
          note?: string
          operation?: string
          price?: number | null
          quantity?: number | null
          related_id?: string | null
          trade_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      watchlists: {
        Row: {
          created_at: string
          currency: string
          id: string
          market: string
          name: string
          notes: string | null
          symbol: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          market: string
          name: string
          notes?: string | null
          symbol: string
          user_id?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          market?: string
          name?: string
          notes?: string | null
          symbol?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watchlists_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watchlists_user_id_fkey"
            columns: ["user_id"]
            referencedRelation: "public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      public_profiles: {
        Row: {
          base_currency: string | null
          id: string | null
          role: Database["public"]["Enums"]["user_role"] | null
        }
        ComputedFields: never
        Insert: {
          base_currency?: string | null
          id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
        }
        Update: {
          base_currency?: string | null
          id?: string | null
          role?: Database["public"]["Enums"]["user_role"] | null
        }
        Relationships: []
      }
    }
    Functions: {
      delete_own_holding: { Args: { p_id: string }; Returns: number }
      delete_own_report: { Args: { p_report_id: string }; Returns: number }
      delete_own_transaction: { Args: { p_id: string }; Returns: number }
      delete_own_watchlist: { Args: { p_id: string }; Returns: number }
      get_user_role: {
        Args: { uid: string }
        Returns: Database["public"]["Enums"]["user_role"]
      }
    }
    Enums: {
      user_role: "user" | "admin"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      user_role: ["user", "admin"],
    },
  },
} as const